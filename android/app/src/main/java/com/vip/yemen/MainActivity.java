package com.vip.yemen;

import android.os.Bundle;

import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    @Override
    public void onCreate(Bundle savedInstanceState) {
        // الطبقة الأصلية الخاصة بالمنصة: حماية الشاشة + تقييم سلامة الجهاز.
        // تُسجَّل قبل super.onCreate لتصبح متاحة للـ WebView فور إقامة الجسر.
        registerPlugin(ViPGuard.class);
        super.onCreate(savedInstanceState);
    }
}
