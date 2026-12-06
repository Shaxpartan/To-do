package net.overspill.todo;

import android.app.Activity;
import com.android.billingclient.api.*;
import java.util.List;
import java.util.HashSet;
import java.util.Set;
import java.util.Collections;

/** One nonconsumable Play purchase; all callbacks marshal to the Activity thread. */
final class TodoBilling {
    static final String PRODUCT = "remove_ads_lifetime";
    interface Listener { void changed(); void status(String text); }

    private final Activity activity;
    private final Listener listener;
    private final BillingClient client;
    private final Set<String> confirming = new HashSet<>();
    private ProductDetails product;
    private ProductDetails.OneTimePurchaseOfferDetails offer;
    private boolean connecting, closed, purchasePending;
    boolean resolved;
    boolean adFree;
    private String availability = "Checking Google Play…";

    TodoBilling(Activity activity, Listener listener) {
        this.activity = activity;
        this.listener = listener;
        adFree = activity.getPreferences(Activity.MODE_PRIVATE).getBoolean("play_ads_removed", false);
        client = BillingClient.newBuilder(activity)
                .setListener((result, purchases) -> ui(() -> onPurchaseResult(result, purchases)))
                .enablePendingPurchases(PendingPurchasesParams.newBuilder().enableOneTimeProducts().build())
                .enableAutoServiceReconnection()
                .build();
    }

    private void ui(Runnable work) {
        activity.runOnUiThread(() -> { if (!closed) work.run(); });
    }

    void refresh(boolean manual) {
        if (closed) return;
        if (client.isReady()) {
            queryOwned(manual);
            queryProduct();
        } else if (!connecting) {
            connecting = true;
            availability = "Connecting to Google Play…";
            client.startConnection(new BillingClientStateListener() {
                @Override public void onBillingSetupFinished(BillingResult result) { ui(() -> {
                    connecting = false;
                    if (ok(result)) { queryOwned(manual); queryProduct(); }
                    else {
                        availability = "Google Play is unavailable. Try again from a Play-installed build.";
                        if (manual) listener.status(availability);
                        listener.changed();
                    }
                }); }
                @Override public void onBillingServiceDisconnected() { ui(() -> {
                    connecting = false;
                    availability = "Google Play disconnected. Try again.";
                    listener.changed();
                }); }
            });
        }
    }

    private void queryProduct() {
        var input = QueryProductDetailsParams.Product.newBuilder()
                .setProductId(PRODUCT).setProductType(BillingClient.ProductType.INAPP).build();
        client.queryProductDetailsAsync(QueryProductDetailsParams.newBuilder()
                .setProductList(Collections.singletonList(input)).build(), (result, response) -> ui(() -> {
            product = null; offer = null;
            if (ok(result)) for (ProductDetails item : response.getProductDetailsList()) {
                if (!PRODUCT.equals(item.getProductId())) continue;
                List<ProductDetails.OneTimePurchaseOfferDetails> eligible = item.getOneTimePurchaseOfferDetailsList();
                if (eligible != null && !eligible.isEmpty()) { product = item; offer = eligible.get(0); break; }
            }
            availability = offer == null ? "Ad removal is not available from Google Play yet." : "One payment. No subscription.";
            listener.changed();
        }));
    }

    private void queryOwned(boolean manual) {
        client.queryPurchasesAsync(QueryPurchasesParams.newBuilder().setProductType(BillingClient.ProductType.INAPP).build(),
                (result, items) -> ui(() -> {
            if (!ok(result)) {
                if (manual) listener.status("Couldn’t check your Play purchases. Try again.");
                return; // Do not turn ads back on because of a temporary error.
            }
            boolean pending = containsPending(items);
            purchasePending = pending;
            Purchase owned = purchased(items);
            if (owned != null) verifyAndAcknowledge(owned, manual);
            else {
                owned(false);
                if (manual) listener.status(pending ? "Your payment is pending." : "No ad removal purchase found on this Play account.");
            }
        }));
    }

    private void onPurchaseResult(BillingResult result, List<Purchase> items) {
        int code = result.getResponseCode();
        if (code == BillingClient.BillingResponseCode.USER_CANCELED) {
            listener.status("Purchase canceled. Nothing changed."); return;
        }
        if (code == BillingClient.BillingResponseCode.ITEM_ALREADY_OWNED) {
            queryOwned(true); return;
        }
        if (!ok(result) || items == null) {
            listener.status("Purchase didn’t finish. Try again or restore purchases."); return;
        }
        Purchase purchase = purchased(items);
        if (purchase != null) verifyAndAcknowledge(purchase, true);
        else {
            if (containsPending(items)) {
                purchasePending = true;
                listener.status("Payment pending. Ads will be removed when Google Play confirms it.");
                listener.changed();
            }
            queryOwned(false);
        }
    }

    private static Purchase purchased(List<Purchase> items) {
        for (Purchase purchase : items) {
            if (purchase.getProducts().contains(PRODUCT)
                    && purchase.getPurchaseState() == Purchase.PurchaseState.PURCHASED
                    && !purchase.getPurchaseToken().trim().isEmpty()) return purchase;
        }
        return null;
    }
    private static boolean containsPending(List<Purchase> items) {
        for (Purchase purchase : items)
            if (purchase.getProducts().contains(PRODUCT) && purchase.getPurchaseState() == Purchase.PurchaseState.PENDING) return true;
        return false;
    }

    private void verifyAndAcknowledge(Purchase purchase, boolean showStatus) {
        // Closed-test candidate checks the purchase state returned by Play Billing. A production
        // backend should verify the token against the Play Developer API before granting.
        purchasePending = false;
        if (purchase.isAcknowledged()) {
            owned(true);
            if (showStatus) listener.status("Ads removed.");
            return;
        }
        String token = purchase.getPurchaseToken();
        if (!confirming.add(token)) return;
        client.acknowledgePurchase(AcknowledgePurchaseParams.newBuilder().setPurchaseToken(token).build(),
                result -> ui(() -> {
                    confirming.remove(token);
                    if (ok(result)) {
                        owned(true);
                        if (showStatus) listener.status("Ads removed.");
                    } else {
                        if (showStatus) listener.status("Play payment received. Restore purchases to finish confirming.");
                    }
                }));
    }

    private void owned(boolean value) {
        resolved = true;
        adFree = value;
        activity.getPreferences(Activity.MODE_PRIVATE).edit().putBoolean("play_ads_removed", value).apply();
        listener.changed();
    }

    boolean canBuy() { return !adFree && !purchasePending && client.isReady() && product != null && offer != null; }
    String price() { return offer == null ? "" : offer.getFormattedPrice(); }
    String availability() { return purchasePending ? "Your payment is pending." : availability; }

    void buy() {
        if (!canBuy()) { listener.status(availability()); refresh(false); return; }
        var item = BillingFlowParams.ProductDetailsParams.newBuilder()
                .setProductDetails(product).setOfferToken(offer.getOfferToken()).build();
        var result = client.launchBillingFlow(activity, BillingFlowParams.newBuilder()
                .setProductDetailsParamsList(Collections.singletonList(item)).build());
        if (!ok(result)) onPurchaseResult(result, null);
    }

    void close() { closed = true; client.endConnection(); }
    private static boolean ok(BillingResult result) { return result.getResponseCode() == BillingClient.BillingResponseCode.OK; }
}
