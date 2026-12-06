package net.overspill.todo;

import android.content.Intent;
import android.net.Uri;
import com.google.androidbrowserhelper.trusted.LauncherActivity;

/** Opens only the Todo origin; preserves fragments used by links to join a team. */
public final class TodoLauncherActivity extends LauncherActivity {
    private static final Uri HOME = Uri.parse("https://todo.overspill.net/");

    @Override protected Uri getUrlForIntent(Intent intent) {
        if (intent == null || !Intent.ACTION_VIEW.equals(intent.getAction())) return null;
        Uri uri = intent.getData();
        if (uri == null || !uri.isHierarchical()
                || !"https".equals(uri.getScheme())
                || !"todo.overspill.net".equals(uri.getEncodedAuthority())) return null;
        String path = uri.getEncodedPath();
        return "/".equals(path) || "/invite".equals(path) || "/invite/".equals(path) ? uri : null;
    }

    @Override protected Uri getLaunchingUrl() {
        Uri requested = getUrlForIntent(getIntent());
        return requested != null ? requested : HOME;
    }
}
