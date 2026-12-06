package net.overspill.todo;

import android.app.Activity;
import android.view.View;
import android.widget.FrameLayout;
import com.google.android.gms.ads.*;
import com.google.android.ump.*;

/** Consent-gated native anchored banner. No web tags or interstitial inventory. */
final class TodoAds {
    private static final String LIVE_BANNER = "ca-app-pub-5234197479682696/3745324688";
    private static final String TEST_BANNER = "ca-app-pub-3940256099942544/9214589741";
    private final Activity activity;
    private final FrameLayout slot;
    private final Runnable changed;
    private final ConsentInformation consent;
    private AdView banner;
    private boolean eligible, adsAllowed, consentChecked, consentFailed, formOpen, sdkStarting, sdkReady, isLoaded, closed;
    private boolean bannerResumed;
    private int failedWidth, bannerWidth;

    TodoAds(Activity activity, FrameLayout slot, Runnable changed) {
        this.activity = activity;
        this.slot = slot;
        this.changed = changed;
        consent = UserMessagingPlatform.getConsentInformation(activity);
    }

    /** Privacy controls remain independently accessible, including for paid users. */
    boolean hasPrivacyOptions() {
        return consent.getPrivacyOptionsRequirementStatus()
                == ConsentInformation.PrivacyOptionsRequirementStatus.REQUIRED;
    }

    void setVisibility(boolean mayShow, boolean mayRequest) {
        if (closed) return;
        eligible = mayShow;
        adsAllowed = mayRequest;
        if (!adsAllowed) destroyBanner();
        if (eligible && adsAllowed && !consentChecked) requestConsent();
        update();
    }

    private void requestConsent() {
        consentChecked = true;
        formOpen = true;
        update();
        consent.requestConsentInfoUpdate(activity, new ConsentRequestParameters.Builder().build(),
                () -> {
                    if (closed || activity.isFinishing()) return;
                    UserMessagingPlatform.loadAndShowConsentFormIfRequired(activity, error -> {
                        if (closed) return;
                        formOpen = false;
                        // On failure, deliberately don't request banners even if a stale consent result exists.
                        if (error != null) consentFailed = true;
                        update();
                    });
                },
                error -> {
                    if (closed) return;
                    formOpen = false;
                    consentFailed = true;
                    update();
                });
    }

    void showPrivacyOptions() {
        if (!hasPrivacyOptions() || formOpen || closed) return;
        formOpen = true;
        update();
        UserMessagingPlatform.showPrivacyOptionsForm(activity, error -> {
            if (closed) return;
            formOpen = false;
            if (error == null) consentFailed = false;
            failedWidth = 0;
            // Consent choices invalidate any prior ad request.
            destroyBanner();
            update();
        });
    }

    boolean formOpen() { return formOpen; }

    private void update() {
        boolean ready = eligible && adsAllowed && !formOpen && consentChecked && !consentFailed && consent.canRequestAds();
        if (!ready || !isLoaded) slot.setVisibility(View.GONE);
        else slot.setVisibility(View.VISIBLE);
        boolean resume = ready && isLoaded;
        if (banner != null && resume != bannerResumed) {
            if (resume) banner.resume(); else banner.pause();
            bannerResumed = resume;
        }
        if (ready) ensureBanner();
        changed.run();
    }

    private void ensureBanner() {
        if (!sdkReady) {
            if (!sdkStarting) {
                sdkStarting = true;
                new Thread(() -> MobileAds.initialize(activity, status -> activity.runOnUiThread(() -> {
                    if (closed) return;
                    sdkReady = true;
                    update();
                })), "Todo ads initialization").start();
            }
            return;
        }
        float density = activity.getResources().getDisplayMetrics().density;
        int px = ((View) slot.getParent()).getWidth() - slot.getPaddingLeft() - slot.getPaddingRight();
        int width = (int) (px / density);
        if (width < 200 || width == failedWidth) return;
        if (banner != null && width == bannerWidth) return;
        destroyBanner();
        AdView entry = new AdView(activity);
        banner = entry;
        bannerResumed = true;
        bannerWidth = width;
        entry.setAdUnitId(BuildConfig.LIVE_ADS ? LIVE_BANNER : TEST_BANNER);
        entry.setAdSize(AdSize.getCurrentOrientationAnchoredAdaptiveBannerAdSize(activity, width));
        slot.addView(entry, new FrameLayout.LayoutParams(-2, -2, android.view.Gravity.CENTER));
        entry.setAdListener(new AdListener() {
            @Override public void onAdLoaded() {
                if (closed || banner != entry) return;
                isLoaded = true; update();
            }
            @Override public void onAdFailedToLoad(LoadAdError failure) {
                if (closed || banner != entry) return;
                failedWidth = width; destroyBanner(); update();
            }
        });
        entry.loadAd(new AdRequest.Builder().build());
    }

    private void destroyBanner() {
        isLoaded = false;
        bannerResumed = false;
        slot.setVisibility(View.GONE);
        if (banner != null) {
            slot.removeView(banner);
            banner.destroy();
            banner = null;
        }
    }

    void close() { closed = true; destroyBanner(); }
}
