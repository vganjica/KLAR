// Jest test environment setup. Runs once before any test imports.
//
// Sets stub Supabase env vars so modules that import lib/supabase.ts at
// load time don't throw "Missing Supabase env vars". Pure helper tests
// (randomHex, newIdempotencyKey, derivePaymentMode, computeAllocation)
// don't actually call the network, but they live in files that share an
// import root with the Supabase client.

process.env.EXPO_PUBLIC_SUPABASE_URL =
  process.env.EXPO_PUBLIC_SUPABASE_URL || 'https://test-stub.supabase.co';
process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY =
  process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY || 'test-anon-key-stub';
