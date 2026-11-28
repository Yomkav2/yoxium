//! Runs before Tauri creates a webview. MSVC embeds the WebView2 loader itself.
use std::{
    io::{Read, Write},
    os::windows::process::CommandExt,
    process::Command,
    sync::{
        atomic::{AtomicBool, Ordering},
        Arc, Mutex,
    },
    time::{Duration, Instant},
};
use webview2_com::{
    take_pwstr, Microsoft::Web::WebView2::Win32::GetAvailableCoreWebView2BrowserVersionString,
};
use windows::{
    core::{w, HRESULT, PCWSTR, PWSTR},
    Win32::{
        Foundation::{HWND, LPARAM, WPARAM},
        UI::{Controls::*, WindowsAndMessaging::*},
    },
};

const BOOTSTRAPPER_URL: &str = "https://go.microsoft.com/fwlink/p/?LinkId=2124703";
const DOWNLOAD_PAGE: &str = "https://developer.microsoft.com/microsoft-edge/webview2/";
const CREATE_NO_WINDOW: u32 = 0x08000000;
struct Setup {
    result: Mutex<Option<Result<(), String>>>,
    cancelled: AtomicBool,
}
fn runtime_available() -> bool {
    let mut version = PWSTR::null();
    let result =
        unsafe { GetAvailableCoreWebView2BrowserVersionString(PCWSTR::null(), &mut version) };
    let text = if version.is_null() {
        String::new()
    } else {
        take_pwstr(version)
    };
    result.is_ok() && !text.is_empty() && text != "0.0.0.0"
}

pub fn ensure_runtime() -> bool {
    if runtime_available() {
        return true;
    }
    let state = Arc::new(Setup {
        result: Mutex::new(None),
        cancelled: AtomicBool::new(false),
    });
    let worker = state.clone();
    std::thread::spawn(move || {
        let result = install_runtime(&worker);
        *worker.result.lock().unwrap() = Some(result);
    });
    let config = TASKDIALOGCONFIG {
        cbSize: std::mem::size_of::<TASKDIALOGCONFIG>() as u32,
        dwFlags: TDF_CALLBACK_TIMER | TDF_SHOW_MARQUEE_PROGRESS_BAR | TDF_ALLOW_DIALOG_CANCELLATION,
        dwCommonButtons: TDCBF_CANCEL_BUTTON,
        pszWindowTitle: w!("Yoxium — WebView2"),
        pszMainInstruction: w!("Установка Microsoft Edge WebView2"),
        pszContent: w!("WebView2 нужен для интерфейса Yoxium. Скачиваем и устанавливаем его с сайта Microsoft.\n\nПосле установки Yoxium откроется автоматически. Это может занять несколько минут."),
        pfCallback: Some(setup_callback),
        lpCallbackData: Arc::as_ptr(&state) as isize,
        ..Default::default()
    };
    let dialog = unsafe { TaskDialogIndirect(&config, None, None, None) };
    // The callback's state is kept alive until the synchronous dialog returns.
    if dialog.is_err() {
        state.cancelled.store(true, Ordering::Relaxed);
        show_error("Не удалось открыть окно установки WebView2.");
        return false;
    }
    let result = state.result.lock().unwrap().take();
    match result {
        Some(Ok(())) if runtime_available() => true,
        Some(Ok(())) => {
            show_error("WebView2 установлен, но пока недоступен. Перезапустите Yoxium.");
            false
        }
        Some(Err(error)) if !state.cancelled.load(Ordering::Relaxed) => {
            show_error(&error);
            false
        }
        _ => {
            state.cancelled.store(true, Ordering::Relaxed);
            false
        }
    }
}
unsafe extern "system" fn setup_callback(
    hwnd: HWND,
    msg: TASKDIALOG_NOTIFICATIONS,
    button: WPARAM,
    _: LPARAM,
    data: isize,
) -> HRESULT {
    let state = &*(data as *const Setup);
    if msg == TDN_CREATED {
        SendMessageW(
            hwnd,
            TDM_SET_PROGRESS_BAR_MARQUEE.0 as u32,
            Some(WPARAM(1)),
            Some(LPARAM(30)),
        );
    } else if msg == TDN_TIMER {
        let done = state.result.lock().unwrap().is_some();
        if !done {
            return HRESULT(0);
        }
        SendMessageW(
            hwnd,
            TDM_CLICK_BUTTON.0 as u32,
            Some(WPARAM(IDCANCEL.0 as usize)),
            None,
        );
    } else if msg == TDN_BUTTON_CLICKED
        && button.0 == IDCANCEL.0 as usize
        && state.result.lock().unwrap().is_none()
    {
        state.cancelled.store(true, Ordering::Relaxed);
    }
    HRESULT(0)
}
fn install_runtime(state: &Setup) -> Result<(), String> {
    let dir = std::env::temp_dir().join(format!(
        "yoxium-webview2-{}-{}",
        std::process::id(),
        std::time::SystemTime::now()
            .duration_since(std::time::UNIX_EPOCH)
            .unwrap_or_default()
            .as_millis()
    ));
    std::fs::create_dir(&dir).map_err(|_| "Не удалось создать папку установки.")?;
    let path = dir.join("MicrosoftEdgeWebview2Setup.exe");
    let result = (|| {
        let client = reqwest::blocking::Client::builder()
            .https_only(true)
            .connect_timeout(Duration::from_secs(15))
            .timeout(Duration::from_secs(120))
            .build()
            .map_err(|_| "Не удалось подключиться к Microsoft.")?;
        let mut response = client
            .get(BOOTSTRAPPER_URL)
            .send()
            .and_then(|r| r.error_for_status())
            .map_err(|_| "Не удалось скачать WebView2. Проверьте подключение к интернету.")?;
        let mut file = std::fs::OpenOptions::new()
            .create_new(true)
            .write(true)
            .open(&path)
            .map_err(|_| "Не удалось сохранить установщик.")?;
        let mut total = 0;
        let mut buffer = [0u8; 16384];
        loop {
            if state.cancelled.load(Ordering::Relaxed) {
                return Err("Установка отменена.".into());
            }
            let count = response
                .read(&mut buffer)
                .map_err(|_| "Загрузка WebView2 прервана.")?;
            if count == 0 {
                break;
            }
            total += count;
            if total > 10 * 1024 * 1024 {
                return Err("Неожиданный размер установщика WebView2.".into());
            }
            file.write_all(&buffer[..count])
                .map_err(|_| "Не удалось сохранить установщик.")?;
        }
        drop(file);
        // Verify both Authenticode trust and Microsoft as publisher. No execution-policy bypass.
        let verified = Command::new("powershell.exe").args(["-NoProfile", "-NonInteractive", "-Command", "$s = Get-AuthenticodeSignature -LiteralPath $env:YOXIUM_WEBVIEW_SETUP; if ($s.Status -eq 'Valid' -and $s.SignerCertificate.Subject -match '(^|,\\s*)O=Microsoft Corporation(,|$)') { exit 0 }; exit 1"])
            .env("YOXIUM_WEBVIEW_SETUP", &path).creation_flags(CREATE_NO_WINDOW).status().map_err(|_| "Не удалось проверить подпись установщика Microsoft.")?;
        if !verified.success() {
            return Err("Подпись установщика Microsoft не прошла проверку.".into());
        }
        if state.cancelled.load(Ordering::Relaxed) {
            return Err("Установка отменена.".into());
        }
        // Non-elevated: Microsoft's bootstrapper installs for the current user.
        let mut child = Command::new(&path)
            .args(["/silent", "/install"])
            .creation_flags(CREATE_NO_WINDOW)
            .spawn()
            .map_err(|_| "Не удалось запустить установщик WebView2.")?;
        let start = Instant::now();
        loop {
            if let Some(status) = child
                .try_wait()
                .map_err(|_| "Не удалось проверить установку WebView2.")?
            {
                if !status.success() && !runtime_available() {
                    return Err(format!(
                        "Установщик WebView2 завершился с кодом {}.",
                        status.code().unwrap_or(-1)
                    ));
                }
                break;
            }
            // Closing Yoxium leaves Microsoft's installer free to finish safely.
            if state.cancelled.load(Ordering::Relaxed) {
                return Err("Установка продолжится в фоне.".into());
            }
            if start.elapsed() > Duration::from_secs(300) {
                return Err("Установка занимает больше времени. Дождитесь её завершения и снова откройте Yoxium.".into());
            }
            std::thread::sleep(Duration::from_millis(250));
        }
        if runtime_available() {
            Ok(())
        } else {
            Err("WebView2 пока недоступен. Перезагрузите Windows и откройте Yoxium снова.".into())
        }
    })();
    let _ = std::fs::remove_file(&path);
    let _ = std::fs::remove_dir(&dir);
    result
}
fn show_error(error: &str) {
    let text: Vec<u16> = format!("{error}\n\nМожно установить Evergreen WebView2 Runtime вручную:\n{DOWNLOAD_PAGE}\n\nПосле установки запустите Yoxium снова.").encode_utf16().chain(Some(0)).collect();
    unsafe {
        MessageBoxW(
            None,
            PCWSTR(text.as_ptr()),
            w!("Yoxium — WebView2"),
            MB_OK | MB_ICONERROR,
        );
    }
}
