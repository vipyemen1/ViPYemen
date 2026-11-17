# =============================================================================
# ViP Yemen — قواعد R8/ProGuard الخاصة بالتطبيق
# -----------------------------------------------------------------------------
# الهدف: تعتيم واختصار كل ما هو قابل للتعتيم (تعسير الهندسة العكسية)
# مع الإبقاء الحرجة مما تعتمد عليه الطبقة الأصلية وقت التشغيل.
# =============================================================================

# بيانات التصحيح: يُعاد تسمية ملف المصدر فقط (المسارات الأصلية مخفية) مع
# الإبقاء على أرقام الأسطر كي تبقى سجلات الأعطال قابلة للقراءة.
-keepattributes SourceFile,LineNumberTable
-renamesourcefileattribute SourceFile
-keepattributes *Annotation*,Signature, InnerClasses, EnclosingMethod, Exception

# ── جسر JavaScript بين WebView و Capacitor ──────────────────────────────────
-keepclassmembers class * {
    @android.webkit.JavascriptInterface <methods>;
}
-keepclassmembers class * {
    @com.getcapacitor.annotation.PluginMethod <methods>;
}

# ── نواة Capacitor وطبقاتها الأصلية ────────────────────────────────────────
-keep class com.getcapacitor.** { *; }
-keep @com.getcapacitor.annotation.CapacitorPlugin public class * { *; }
-keep public class * extends com.getcapacitor.Plugin { *; }

# ── الطبقة الأصلية للتطبيق (biometric plugin + MainActivity) ────────────────
-keep class com.vip.yemen.** { *; }
-keep class capacitor.nativebiometric.** { *; }
-keep class io.ionic.** { *; }
-keep class com.capgo.printer.** { *; }

# ── مكتبات الشبكة والتصيّد التي تعتمد على الانعكاس ─────────────────────────
-dontwarn org.slf4j.**
-dontwarn javax.annotation.**

# ── إعادة حزم الأصناف المتبقية إلى أسماء قصيرة عشوائية ─────────────────────
-repackageclasses 'a'
-allowaccessmodification
-overloadaggressively
