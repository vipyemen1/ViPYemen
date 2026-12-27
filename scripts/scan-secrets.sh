#!/usr/bin/env sh
# 🔐 حاجز الأسرار — يمنع تسريب التوكنات وملفات التوقيع في المستودع.
#
# يفحص:
#   1) أي ملف توقيع أو كلمات مرور متعقَّب في git (.p12 / .jks / .keystore / keystore.properties).
#   2) الملفات المتعقَّبة بحثاً عن أنماط أسرار معروفة (توكن بوت تلجرام · توكن فيسبوك ·
#      مفاتيح مزوّدي الخدمات · مفاتيح خاصة). أي سطر يحمل الوسم
#      `legacy-leaked-secret-allowlisted` يُتجاوز، لأنه سرّ قديم معروف ومنتظر الإزالة.
#
# يُشغَّل آلياً من `.github/workflows/secret-scan.yml` عند كل دفع وطلب دمج،
# ويمكن تشغيله يدوياً:  sh scripts/scan-secrets.sh
set -eu

FAIL=0

# 1) ملفات التوقيع وكلمات المرور يجب ألا تكون متعقَّبة أبداً.
SIGNING_FILES=$(git ls-files | grep -E -i '\.(p12|jks|keystore)$|(^|/)keystore\.properties$' || true)
if [ -n "$SIGNING_FILES" ]; then
  echo "🔐 حاجز الأسرار: ملفات توقيع/كلمات مرور متعقَّبة في git (يجب ألا تكون متعقَّبة):"
  printf '%s\n' "$SIGNING_FILES"
  echo ""
  FAIL=1
fi

PATTERNS='[0-9]{8,10}:AA[A-Za-z0-9_-]{30,}|EAAG[A-Za-z0-9]{20,}|sk_live_[A-Za-z0-9]{20,}|AIza[A-Za-z0-9_-]{30,}|xox[baprs]-[A-Za-z0-9-]{10,}|ghp_[A-Za-z0-9]{30,}'

# لا نفحص الحاجز نفسه (يحتوي أنماط الفحص لا أسراراً).
FILES=$(git ls-files | grep -v -e '^scripts/scan-secrets\.sh$' -e '^\\.github/workflows/secret-scan\\.yml$' || true)

if [ -n "$FILES" ]; then
  HITS=$(printf '%s\n' "$FILES" | xargs -r grep -n -I -E "$PATTERNS" 2>/dev/null | grep -v 'legacy-leaked-secret-allowlisted' || true)
  if [ -n "$HITS" ]; then
    echo "🔐 حاجز الأسرار: وُجدت أسرار مكتوبة صريحةً في ملفات المستودع:"
    printf '%s\n' "$HITS"
    echo ""
    FAIL=1
  fi

  KEYS=$(printf '%s\n' "$FILES" | xargs -r grep -n -I -E 'BEGIN (RSA |EC |OPENSSH )?PRIVATE KEY' 2>/dev/null | grep -v 'legacy-leaked-secret-allowlisted' || true)
  if [ -n "$KEYS" ]; then
    echo "🔐 حاجز الأسرار: وُجدت مفاتيح خاصة مكتوبة صريحةً:"
    printf '%s\n' "$KEYS"
    echo ""
    FAIL=1
  fi
fi

if [ "$FAIL" -eq 1 ]; then
  echo "الحل: أزل الملف/القيمة من تتبع git (git rm --cached) واحفظ السرّ في GitHub Secrets فقط."
  echo "      إن كان السرّ قد ظهر في تاريخ المستودع فبدّله من مصدره."
  exit 1
fi

echo "✅ حاجز الأسرار: لا ملفات توقيع متعقَّبة ولا أسرار مكتوبة صريحةً في ملفات المستودع."
