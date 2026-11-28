# Yoxium не запускается в Windows: WebView2

## Если написано «WebView2Loader.dll не найден»

Обновите EXE Yoxium на версию **0.6.10 или новее**. Старые автономные сборки MinGW требовали отдельную DLL загрузчика. Установленный WebView2 Runtime её не заменяет. В новой сборке загрузчик включён в EXE; рядом с приложением не нужны дополнительные DLL.

Скачивание отдельных DLL с посторонних сайтов не требуется.

## Если отсутствует Microsoft Edge WebView2 Runtime

Новый Yoxium проверяет Runtime **до открытия интерфейса**. При его отсутствии появляется обычное окно Windows с ходом установки. Приложение скачивает официальный Evergreen Bootstrapper по HTTPS, проверяет подпись Microsoft, запускает установку для текущего пользователя и затем открывает интерфейс. Права администратора обычно не нужны. Интернет нужен только при первой установке и для обычной работы приложения.

Если установка не удалась:

1. Откройте [официальную страницу Microsoft WebView2](https://developer.microsoft.com/microsoft-edge/webview2/).
2. В разделе **Evergreen Bootstrapper** скачайте и запустите установщик. Для компьютера без интернета скачайте **Evergreen Standalone Installer x64** на другом устройстве и перенесите файл.
3. Закройте старые экземпляры Yoxium и откройте новый EXE. Если установщик просит перезагрузку, перезагрузите Windows.

Если установщик сообщает, что Runtime уже установлен, но Yoxium всё равно его не видит, проверьте, что запускаете новый EXE. На управляемом компьютере установка может быть ограничена политиками организации; передайте текст ошибки администратору.

## Для сборки из исходников

Автономный Windows EXE собирается через **MSVC**, чтобы `webview2-com` статически включил загрузчик. MinGW-сборка без поставки `WebView2Loader.dll` не является автономной.

На Linux нужны LLVM/Clang (`clang-cl`, `lld-link`, `llvm-rc`), `rustup target add x86_64-pc-windows-msvc` и `cargo install --locked cargo-xwin`. `scripts/release.sh` использует cargo-xwin и статический C/C++ runtime. Проверка `python3 scripts/check-windows-imports.py путь/к/yoxium.exe` блокирует публикацию EXE с внешним загрузчиком или C/C++ runtime.

Документация: [распространение WebView2](https://learn.microsoft.com/microsoft-edge/webview2/concepts/distribution), [MSVC-кросс-компиляция Tauri](https://v2.tauri.app/distribute/windows-installer/).
