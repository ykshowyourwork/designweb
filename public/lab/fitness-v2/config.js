// The one switch for accounts. null = no server yet: no login, no sign-up, no password is ever asked for.
// Later (see DATA.md and backend/SETUP.md):
//   import { openStore, memberDb } from "./store.js";
//   import { makeBackend } from "./supabase-adapter.js";
//   export const BACKEND = makeBackend({ supabase, openLocal: (uid) => openStore(memberDb(uid)), siteUrl });
// memberDb gives each member their own local database, so two people on one phone never share a copy.
export const BACKEND = null;
