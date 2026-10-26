package com.vip.yemen;

import android.app.Activity;
import android.content.pm.ApplicationInfo;
import android.os.Build;
import android.os.Debug;
import android.view.WindowManager;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

import java.io.File;

/**
 * ViPGuard — طبقة أندرويد أصلية خاصة بالمنصة (ليست مكتبة خارجية).
 *
 * مهمتان:
 *
 * 1) حماية الشاشة (FLAG_SECURE): تمنع التقاط لقطات الشاشة وتسجيل الشاشة
 *    والظهور في قائمة التطبيقات الأخيرة أثناء تصفّح لوحة التحكم.
 *    تُفعَّل من الواجهة عند فتح /admin وتُرفع عند الخروج منها.
 *
 * 2) تقييم سلامة الجهاز (integrity): مؤشرات أمان تُبلَّغ بها الواجهة —
 *    نسخة Debug قابلة للتجهيز، مصحّب تنصيب (debugger)، مؤشرات Root شائعة،
 *    وبناء test-keys. المؤشرات مُعادَلة إلى سلوك الحماية في الواجهة، ولا
 *    تُقدَّم هنا كضمان عدم الاختراق — بل كإشارة دفاعية إضافية.
 */
@CapacitorPlugin(name = "ViPGuard")
public class ViPGuard extends Plugin {

    /**
     * تفعيل/رفع حماية محتوى الشاشة من لقطات الشاشة والتسجيل.
     * استدعاء: ViPGuard.setSecure({ enabled: true | false })
     */
    @PluginMethod
    public void setSecure(PluginCall call) {
        final Boolean enabled = call.getBoolean("enabled", Boolean.TRUE);
        final Activity activity = getActivity();
        if (activity == null) {
            call.reject("activity-unavailable");
            return;
        }
        activity.runOnUiThread(() -> {
            if (Boolean.TRUE.equals(enabled)) {
                activity.getWindow().addFlags(WindowManager.LayoutParams.FLAG_SECURE);
            } else {
                activity.getWindow().clearFlags(WindowManager.LayoutParams.FLAG_SECURE);
            }
            JSObject ret = new JSObject();
            ret.put("enabled", Boolean.TRUE.equals(enabled));
            call.resolve(ret);
        });
    }

    /**
     * إشارة سلامة الجهاز الحالية.
     * استدعاء: ViPGuard.integrity() → { debuggable, debuggerConnected, rooted, testKeys }
     */
    @PluginMethod
    public void integrity(PluginCall call) {
        JSObject ret = new JSObject();
        ret.put("debuggable", isDebuggable());
        ret.put("debuggerConnected", Debug.isDebuggerConnected());
        ret.put("testKeys", Build.TAGS != null && Build.TAGS.contains("test-keys"));
        ret.put("rooted", hasRootMarkers());
        call.resolve(ret);
    }

    private boolean isDebuggable() {
        try {
            ApplicationInfo info = getContext().getApplicationInfo();
            return (info.flags & ApplicationInfo.FLAG_DEBUGGABLE) != 0;
        } catch (Exception e) {
            return false;
        }
    }

    /** مؤشرات Root شائعة فقط — فحص سلبي لا يمنع التشغيل ولا يُصدر أحكاماً. */
    private boolean hasRootMarkers() {
        String[] markers = {
            "/system/bin/su",
            "/system/xbin/su",
            "/sbin/su",
            "/su/bin/su",
            "/data/local/su",
            "/data/local/bin/su",
            "/system/app/Superuser.apk",
            "/sbin/.magisk",
            "/data/adb/magisk",
            "/system/bin/magisk",
            "/system/xbin/daemonsu"
        };
        for (int i = 0; i < markers.length; i++) {
            try {
                if (new File(markers[i]).exists()) {
                    return true;
                }
            } catch (Exception ignored) {
                // أجهزة تمنع الوصول للمقارنة — نتجاوز بصمت
            }
        }
        return false;
    }
}
