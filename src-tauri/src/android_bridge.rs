#[cfg(target_os = "android")]
fn get_main_activity_class<'a>(
    env: &mut jni::JNIEnv<'a>,
) -> Result<jni::objects::JClass<'a>, String> {
    let ctx = ndk_context::android_context();
    let activity = unsafe { jni::objects::JObject::from_raw(ctx.context() as *mut _) };
    if activity.is_null() {
        return Err("Android Activity context is null".into());
    }

    // ndk_context may contain Application, not MainActivity. Always resolve
    // our bridge through the Android application's class loader.
    let class_loader = env
        .call_method(
            &activity,
            "getClassLoader",
            "()Ljava/lang/ClassLoader;",
            &[],
        )
        .map_err(|e| {
            if env.exception_check().unwrap_or(false) {
                let _ = env.exception_clear();
            }
            e.to_string()
        })?
        .l()
        .map_err(|e| e.to_string())?;

    let class_name = env
        .new_string("dev.yoxium.app.MainActivity")
        .map_err(|e| e.to_string())?;
    let loaded = env
        .call_method(
            &class_loader,
            "loadClass",
            "(Ljava/lang/String;)Ljava/lang/Class;",
            &[jni::objects::JValue::Object(&class_name)],
        )
        .map_err(|e| {
            if env.exception_check().unwrap_or(false) {
                let _ = env.exception_clear();
            }
            e.to_string()
        })?
        .l()
        .map_err(|e| e.to_string())?;

    Ok(loaded.into())
}

#[cfg(target_os = "android")]
pub fn install_apk(file_path: &str) -> Result<bool, String> {
    let ctx = ndk_context::android_context();
    let vm = unsafe { jni::JavaVM::from_raw(ctx.vm() as *mut _) }.map_err(|e| e.to_string())?;
    let mut env = vm.attach_current_thread().map_err(|e| e.to_string())?;

    let class = match get_main_activity_class(&mut env) {
        Ok(c) => c,
        Err(e) => {
            if env.exception_check().unwrap_or(false) {
                let _ = env.exception_clear();
            }
            return Err(e);
        }
    };

    let j_path = env.new_string(file_path).map_err(|e| {
        if env.exception_check().unwrap_or(false) {
            let _ = env.exception_clear();
        }
        e.to_string()
    })?;

    let res = env.call_static_method(
        &class,
        "installApk",
        "(Ljava/lang/String;)Z",
        &[jni::objects::JValue::Object(&j_path)],
    );

    if env.exception_check().unwrap_or(false) {
        let _ = env.exception_describe();
        let _ = env.exception_clear();
        return Err("JNI exception occurred in installApk".into());
    }

    let val = res.map_err(|e| e.to_string())?;
    val.z().map_err(|e| e.to_string())
}

#[cfg(target_os = "android")]
pub fn save_download(bytes: &[u8], name: &str, mime_type: &str, folder_uri: Option<&str>) -> Result<String, String> {
    let ctx = ndk_context::android_context();
    let vm = unsafe { jni::JavaVM::from_raw(ctx.vm() as *mut _) }.map_err(|e| e.to_string())?;
    let mut env = vm.attach_current_thread().map_err(|e| e.to_string())?;
    let class = get_main_activity_class(&mut env)?;
    let data = env.byte_array_from_slice(bytes).map_err(|e| e.to_string())?;
    let name = env.new_string(name).map_err(|e| e.to_string())?;
    let mime = env.new_string(mime_type).map_err(|e| e.to_string())?;
    let folder = env.new_string(folder_uri.unwrap_or("")).map_err(|e| e.to_string())?;
    let result = env.call_static_method(
        class,
        "saveDownload",
        "([BLjava/lang/String;Ljava/lang/String;Ljava/lang/String;)Ljava/lang/String;",
        &[
            jni::objects::JValue::Object(&data),
            jni::objects::JValue::Object(&name),
            jni::objects::JValue::Object(&mime),
            jni::objects::JValue::Object(&folder),
        ],
    ).map_err(|e| {
        if env.exception_check().unwrap_or(false) { let _ = env.exception_clear(); }
        e.to_string()
    })?.l().map_err(|e| e.to_string())?;
    if result.is_null() { return Err("Could not save download".into()); }
    env.get_string(&jni::objects::JString::from(result))
        .map(|s| s.to_string_lossy().into_owned())
        .map_err(|e| e.to_string())
}

#[cfg(target_os = "android")]
pub fn start_download_folder_picker() -> Result<(), String> { call_string("startDownloadFolderPicker", "") }

#[cfg(target_os = "android")]
pub fn poll_download_folder_picker() -> Result<String, String> {
    let ctx = ndk_context::android_context();
    let vm = unsafe { jni::JavaVM::from_raw(ctx.vm() as *mut _) }.map_err(|e| e.to_string())?;
    let mut env = vm.attach_current_thread().map_err(|e| e.to_string())?;
    let class = get_main_activity_class(&mut env)?;
    let value = env.call_static_method(&class, "pollDownloadFolderPicker", "()Ljava/lang/String;", &[]).map_err(|e| e.to_string())?.l().map_err(|e| e.to_string())?;
    if value.is_null() { return Ok("__PENDING__".into()); }
    env.get_string(&jni::objects::JString::from(value)).map(|s| s.to_string_lossy().into_owned()).map_err(|e| e.to_string())
}

#[cfg(target_os = "android")]
pub fn update_media_notification(
    title: &str,
    artist: &str,
    cover_url: &str,
    duration_ms: i64,
    position_ms: i64,
    is_playing: bool,
) -> Result<(), String> {
    let ctx = ndk_context::android_context();
    let vm = unsafe { jni::JavaVM::from_raw(ctx.vm() as *mut _) }.map_err(|e| e.to_string())?;
    let mut env = vm.attach_current_thread().map_err(|e| e.to_string())?;

    let class = match get_main_activity_class(&mut env) {
        Ok(c) => c,
        Err(e) => {
            if env.exception_check().unwrap_or(false) {
                let _ = env.exception_clear();
            }
            return Err(e);
        }
    };

    let j_title = env.new_string(title).map_err(|e| {
        if env.exception_check().unwrap_or(false) {
            let _ = env.exception_clear();
        }
        e.to_string()
    })?;
    let j_artist = env.new_string(artist).map_err(|e| {
        if env.exception_check().unwrap_or(false) {
            let _ = env.exception_clear();
        }
        e.to_string()
    })?;
    let j_cover = env.new_string(cover_url).map_err(|e| {
        if env.exception_check().unwrap_or(false) {
            let _ = env.exception_clear();
        }
        e.to_string()
    })?;

    let _ = env.call_static_method(
        &class,
        "updateMediaNotification",
        "(Ljava/lang/String;Ljava/lang/String;Ljava/lang/String;JJZ)V",
        &[
            jni::objects::JValue::Object(&j_title),
            jni::objects::JValue::Object(&j_artist),
            jni::objects::JValue::Object(&j_cover),
            jni::objects::JValue::Long(duration_ms),
            jni::objects::JValue::Long(position_ms),
            jni::objects::JValue::Bool(if is_playing { 1 } else { 0 }),
        ],
    );

    if env.exception_check().unwrap_or(false) {
        let _ = env.exception_clear();
    }

    Ok(())
}

#[cfg(target_os = "android")]
pub fn clear_media_notification() -> Result<(), String> {
    let ctx = ndk_context::android_context();
    let vm = unsafe { jni::JavaVM::from_raw(ctx.vm() as *mut _) }.map_err(|e| e.to_string())?;
    let mut env = vm.attach_current_thread().map_err(|e| e.to_string())?;

    let class = match get_main_activity_class(&mut env) {
        Ok(c) => c,
        Err(e) => {
            if env.exception_check().unwrap_or(false) {
                let _ = env.exception_clear();
            }
            return Err(e);
        }
    };

    let _ = env.call_static_method(&class, "clearMediaNotification", "()V", &[]);
    if env.exception_check().unwrap_or(false) {
        let _ = env.exception_clear();
    }

    Ok(())
}

#[cfg(not(target_os = "android"))]
pub fn install_apk(_file_path: &str) -> Result<bool, String> {
    Ok(false)
}

#[cfg(not(target_os = "android"))]
pub fn save_download(_bytes: &[u8], _name: &str, _mime_type: &str, _folder_uri: Option<&str>) -> Result<String, String> {
    Err("android_only".into())
}

#[cfg(not(target_os = "android"))]
pub fn update_media_notification(
    _title: &str,
    _artist: &str,
    _cover_url: &str,
    _duration_ms: i64,
    _position_ms: i64,
    _is_playing: bool,
) -> Result<(), String> {
    Ok(())
}

#[cfg(not(target_os = "android"))]
pub fn clear_media_notification() -> Result<(), String> {
    Ok(())
}

#[cfg(target_os = "android")]
fn call_string(method: &str, value: &str) -> Result<(), String> {
    let ctx = ndk_context::android_context();
    let vm = unsafe { jni::JavaVM::from_raw(ctx.vm() as *mut _) }.map_err(|e| e.to_string())?;
    let mut env = vm.attach_current_thread().map_err(|e| e.to_string())?;
    let class = get_main_activity_class(&mut env)?;
    let value = env.new_string(value).map_err(|e| e.to_string())?;
    let called = env.call_static_method(
        &class,
        method,
        "(Ljava/lang/String;)V",
        &[jni::objects::JValue::Object(&value)],
    );
    if let Err(error) = called {
        if env.exception_check().unwrap_or(false) {
            let _ = env.exception_clear();
        }
        return Err(error.to_string());
    }
    Ok(())
}
#[cfg(target_os = "android")]
pub fn audio_command(command: &str) -> Result<(), String> {
    call_string("audioCommand", command)
}
#[cfg(not(target_os = "android"))]
pub fn audio_command(_command: &str) -> Result<(), String> {
    Err("android_only".into())
}
#[cfg(target_os = "android")]
pub fn open_auth(label: &str, url: &str, script: &str) -> Result<(), String> {
    call_string(
        "openAuth",
        &serde_json::json!({"label":label,"url":url,"script":script}).to_string(),
    )
}
#[cfg(target_os = "android")]
pub fn close_auth(label: &str) {
    let _ = call_string("closeAuth", label);
}
#[cfg(target_os = "android")]
pub fn auth_open(label: &str) -> bool {
    (|| -> Result<bool, String> {
        let ctx = ndk_context::android_context();
        let vm = unsafe { jni::JavaVM::from_raw(ctx.vm() as *mut _) }.map_err(|e| e.to_string())?;
        let mut env = vm.attach_current_thread().map_err(|e| e.to_string())?;
        let class = get_main_activity_class(&mut env)?;
        let label = env.new_string(label).map_err(|e| e.to_string())?;
        env.call_static_method(
            &class,
            "isAuthOpen",
            "(Ljava/lang/String;)Z",
            &[jni::objects::JValue::Object(&label)],
        )
        .and_then(|v| v.z())
        .map_err(|e| e.to_string())
    })()
    .unwrap_or(false)
}
#[cfg(target_os = "android")]
pub fn auth_cookies(label: &str, url: &str) -> Result<Option<String>, String> {
    let ctx = ndk_context::android_context();
    let vm = unsafe { jni::JavaVM::from_raw(ctx.vm() as *mut _) }.map_err(|e| e.to_string())?;
    let mut env = vm.attach_current_thread().map_err(|e| e.to_string())?;
    let class = get_main_activity_class(&mut env)?;
    let label = env.new_string(label).map_err(|e| e.to_string())?;
    let url = env.new_string(url).map_err(|e| e.to_string())?;
    let result = env.call_static_method(&class, "getAuthCookies", "(Ljava/lang/String;Ljava/lang/String;)Ljava/lang/String;", &[jni::objects::JValue::Object(&label), jni::objects::JValue::Object(&url)]).map_err(|e| e.to_string())?.l().map_err(|e| e.to_string())?;
    if result.is_null() { return Ok(None); }
    let value: jni::objects::JString = result.into();
    env.get_string(&value).map(|s| Some(s.into())).map_err(|e| e.to_string())
}
