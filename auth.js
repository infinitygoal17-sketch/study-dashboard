/* Google sign-in + per-user progress on the MedKey Supabase project.
   Same approach as the students dashboard: Supabase Auth with the Google provider,
   one row per user. Here the row is the user's own dashboard state and RLS lets
   each person read and write only their own row, so no server key is needed. */
(function () {
  'use strict';

  var SB_URL = 'https://mjisicnnkbkqtugpprsk.supabase.co';
  var SB_KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Im1qaXNpY25ua2JrcXR1Z3BwcnNrIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTYwNjAwNTYsImV4cCI6MjExMTYzNjA1Nn0.AJQiNRByRsFcVYF2lHM2970DenuNfFZkwYDWHKZXTdQ';
  var TABLE = 'study_progress';

  var client = null, session = null, ready = false, listeners = [];

  function emit() {
    for (var i = 0; i < listeners.length; i++) {
      try { listeners[i](session); } catch (e) { /* one bad listener must not stop the rest */ }
    }
  }

  function init() {
    if (!window.supabase || !window.supabase.createClient) { ready = true; emit(); return; }
    try {
      client = window.supabase.createClient(SB_URL, SB_KEY, {
        auth: { flowType: 'pkce', persistSession: true, autoRefreshToken: true, detectSessionInUrl: true }
      });
    } catch (e) { client = null; ready = true; emit(); return; }

    client.auth.getSession().then(function (res) {
      session = (res && res.data && res.data.session) || null;
      ready = true;
      emit();
    }).catch(function () { ready = true; emit(); });

    client.auth.onAuthStateChange(function (evt, s) {
      if (evt === 'INITIAL_SESSION') return;
      session = s || null;
      ready = true;
      emit();
    });
  }

  function signIn() {
    if (!client) return false;
    var back = location.origin + location.pathname;
    client.auth.signInWithOAuth({
      provider: 'google',
      options: { redirectTo: back, queryParams: { prompt: 'select_account' } }
    }).then(function (r) {
      if (r && r.error) window.location.href = back;
    });
    return true;
  }

  function signOut() {
    if (!client) return;
    client.auth.signOut().then(function () { session = null; emit(); }).catch(function () {});
  }

  function displayName(u) {
    var m = u.user_metadata || {};
    return m.full_name || m.name || (u.email || '').split('@')[0];
  }
  function avatar(u) {
    var m = u.user_metadata || {};
    return m.avatar_url || m.picture || '';
  }

  function pull() {
    if (!client || !session) return Promise.resolve(null);
    return client.from(TABLE).select('data').eq('user_id', session.user.id).limit(1)
      .then(function (r) { return r && r.data && r.data.length ? r.data[0].data : null; })
      .catch(function () { return null; });
  }

  function push(data) {
    if (!client || !session) return Promise.resolve(false);
    var u = session.user;
    return client.from(TABLE).upsert({
      user_id: u.id,
      email: u.email || null,
      name: displayName(u),
      data: data,
      updated_at: new Date().toISOString()
    }, { onConflict: 'user_id' }).then(function (r) {
      return !(r && r.error);
    }).catch(function () { return false; });
  }

  window.AUTH = {
    init: init, signIn: signIn, signOut: signOut, pull: pull, push: push,
    on: function (f) { listeners.push(f); },
    user: function () { return session && session.user ? session.user : null; },
    displayName: displayName, avatar: avatar,
    isReady: function () { return ready; },
    isAvailable: function () { return !!client; },
    hasSession: function () { return !!session; }
  };
})();
