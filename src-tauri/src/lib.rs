use base64::{engine::general_purpose::STANDARD, Engine as _};
use std::fs;
use std::path::{Path, PathBuf};

const KEYRING_SERVICE: &str = "com.lakzeefitness.app";

fn sanitize_filename(raw: &str) -> String {
    let base = Path::new(raw)
        .file_name()
        .and_then(|n| n.to_str())
        .unwrap_or("lakzee-export.pdf");

    let cleaned: String = base
        .chars()
        .map(|c| {
            if c.is_ascii_alphanumeric() || matches!(c, '.' | '-' | '_') {
                c
            } else {
                '_'
            }
        })
        .collect();

    if cleaned.trim_matches('.').is_empty() {
        "lakzee-export.pdf".to_string()
    } else {
        cleaned
    }
}

fn unique_download_path(dir: &Path, filename: &str) -> PathBuf {
    let candidate = dir.join(filename);
    if !candidate.exists() {
        return candidate;
    }
    let stem = Path::new(filename)
        .file_stem()
        .and_then(|s| s.to_str())
        .unwrap_or("lakzee-export");
    let ext = Path::new(filename).extension().and_then(|e| e.to_str());

    for idx in 1..=999 {
        let next_name = match ext {
            Some(ext_str) if !ext_str.is_empty() => format!("{stem} ({idx}).{ext_str}"),
            _ => format!("{stem} ({idx})"),
        };
        let next_path = dir.join(next_name);
        if !next_path.exists() {
            return next_path;
        }
    }
    candidate
}

#[tauri::command]
fn set_secure_token(key: String, value: String) -> Result<(), String> {
    #[cfg(target_os = "windows")]
    {
        let entry = keyring::Entry::new(KEYRING_SERVICE, &key).map_err(|e| e.to_string())?;
        entry.set_password(&value).map_err(|e| e.to_string())?;
        return Ok(());
    }
    #[cfg(not(target_os = "windows"))]
    {
        let _ = (key, value);
        Ok(())
    }
}

#[tauri::command]
fn get_secure_token(key: String) -> Result<Option<String>, String> {
    #[cfg(target_os = "windows")]
    {
        let entry = keyring::Entry::new(KEYRING_SERVICE, &key).map_err(|e| e.to_string())?;
        return match entry.get_password() {
            Ok(secret) => Ok(Some(secret)),
            Err(keyring::Error::NoEntry) => Ok(None),
            Err(err) => Err(err.to_string()),
        };
    }
    #[cfg(not(target_os = "windows"))]
    {
        let _ = key;
        Ok(None)
    }
}

#[tauri::command]
fn delete_secure_token(key: String) -> Result<(), String> {
    #[cfg(target_os = "windows")]
    {
        let entry = keyring::Entry::new(KEYRING_SERVICE, &key).map_err(|e| e.to_string())?;
        return match entry.delete_credential() {
            Ok(()) | Err(keyring::Error::NoEntry) => Ok(()),
            Err(err) => Err(err.to_string()),
        };
    }
    #[cfg(not(target_os = "windows"))]
    {
        let _ = key;
        Ok(())
    }
}

#[tauri::command]
fn save_file_to_downloads(filename: String, base64_data: String) -> Result<String, String> {
    let bytes = STANDARD
        .decode(base64_data.trim())
        .map_err(|e| format!("Invalid export data: {e}"))?;

    let downloads_dir = dirs::download_dir()
        .or_else(dirs::document_dir)
        .ok_or_else(|| "Unable to locate Downloads directory".to_string())?;

    fs::create_dir_all(&downloads_dir).map_err(|e| e.to_string())?;
    let safe_name = sanitize_filename(&filename);
    let target_path = unique_download_path(&downloads_dir, &safe_name);
    fs::write(&target_path, bytes).map_err(|e| format!("Failed to write file: {e}"))?;

    Ok(target_path.to_string_lossy().into_owned())
}

#[tauri::command]
fn open_external_url(url: String) -> Result<(), String> {
    let trimmed = url.trim();
    let lower = trimmed.to_ascii_lowercase();
    let allowed = [
        "https://",
        "http://",
        "whatsapp://",
        "upi://",
        "tez://",
        "phonepe://",
        "paytmmp://",
        "mailto:",
        "tel:",
    ]
    .iter()
    .any(|prefix| lower.starts_with(prefix));

    if !allowed {
        return Err("Blocked unsupported URL scheme".to_string());
    }

    #[cfg(target_os = "windows")]
    {
        use std::os::windows::process::CommandExt;
        const CREATE_NO_WINDOW: u32 = 0x08000000;
        std::process::Command::new("powershell")
            .args([
                "-NoProfile",
                "-NonInteractive",
                "-WindowStyle",
                "Hidden",
                "-Command",
                "Start-Process -FilePath $env:LAKZEE_OPEN_URL",
            ])
            .env("LAKZEE_OPEN_URL", trimmed)
            .creation_flags(CREATE_NO_WINDOW)
            .spawn()
            .map_err(|e| format!("Failed to open external URL: {e}"))?;
        return Ok(());
    }

    #[cfg(not(target_os = "windows"))]
    {
        let _ = trimmed;
        Err("External URL launcher only configured on Windows desktop".to_string())
    }
}

#[tauri::command]
fn get_windows_alarm_status() -> serde_json::Value {
    #[cfg(target_os = "windows")]
    {
        return serde_json::json!({
            "platform": "windows",
            "backend": "winrt-toast",
            "notifications": "granted",
            "exactAlarm": "granted",
            "canSchedule": true
        });
    }
    #[cfg(not(target_os = "windows"))]
    {
        serde_json::json!({
            "platform": "desktop",
            "backend": "web-audio",
            "notifications": "unsupported",
            "exactAlarm": "unsupported",
            "canSchedule": false
        })
    }
}

#[tauri::command]
fn show_windows_alarm_notification(title: String, body: String, sound: bool) -> Result<(), String> {
    #[cfg(target_os = "windows")]
    {
        use std::os::windows::process::CommandExt;
        const CREATE_NO_WINDOW: u32 = 0x08000000;
        let ps_script = concat!(
            "try {",
            " [Windows.UI.Notifications.ToastNotificationManager, Windows.UI.Notifications, ContentType = WindowsRuntime] > $null;",
            " $template = [Windows.UI.Notifications.ToastNotificationManager]::GetTemplateContent([Windows.UI.Notifications.ToastTemplateType]::ToastText02);",
            " $textNodes = $template.GetElementsByTagName('text');",
            " $textNodes.Item(0).AppendChild($template.CreateTextNode($env:LAKZEE_ALARM_TITLE)) > $null;",
            " $textNodes.Item(1).AppendChild($template.CreateTextNode($env:LAKZEE_ALARM_BODY)) > $null;",
            " $toast = [Windows.UI.Notifications.ToastNotification]::new($template);",
            " $notifier = [Windows.UI.Notifications.ToastNotificationManager]::CreateToastNotifier('Lakzee Fitness');",
            " $notifier.Show($toast);",
            "} catch {};",
            "if ($env:LAKZEE_ALARM_SOUND -eq '1') { try { [System.Media.SystemSounds]::Exclamation.Play() } catch {} }"
        );
        std::process::Command::new("powershell")
            .args([
                "-NoProfile",
                "-NonInteractive",
                "-WindowStyle",
                "Hidden",
                "-Command",
                ps_script,
            ])
            .env("LAKZEE_ALARM_TITLE", title.chars().take(120).collect::<String>())
            .env("LAKZEE_ALARM_BODY", body.chars().take(240).collect::<String>())
            .env("LAKZEE_ALARM_SOUND", if sound { "1" } else { "0" })
            .creation_flags(CREATE_NO_WINDOW)
            .spawn()
            .map_err(|e| format!("Failed to display Windows alarm toast: {e}"))?;
        return Ok(());
    }
    #[cfg(not(target_os = "windows"))]
    {
        let _ = (title, body, sound);
        Ok(())
    }
}

#[tauri::command]
fn open_windows_notification_settings() -> Result<(), String> {
    #[cfg(target_os = "windows")]
    {
        use std::os::windows::process::CommandExt;
        const CREATE_NO_WINDOW: u32 = 0x08000000;
        std::process::Command::new("powershell")
            .args([
                "-NoProfile",
                "-NonInteractive",
                "-WindowStyle",
                "Hidden",
                "-Command",
                "Start-Process 'ms-settings:notifications'",
            ])
            .creation_flags(CREATE_NO_WINDOW)
            .spawn()
            .map_err(|e| format!("Failed to open Windows notification settings: {e}"))?;
        return Ok(());
    }
    #[cfg(not(target_os = "windows"))]
    {
        Ok(())
    }
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .invoke_handler(tauri::generate_handler![
            set_secure_token,
            get_secure_token,
            delete_secure_token,
            save_file_to_downloads,
            open_external_url,
            get_windows_alarm_status,
            show_windows_alarm_notification,
            open_windows_notification_settings
        ])
        .run(tauri::generate_context!())
        .expect("error while running Lakzee Fitness desktop application");
}
