// The environment the server runs with. One module, so a test can hand in its own (it stubs this file as it stubbed cloudflare:workers on the Site).
export const env=process.env as Record<string,string|undefined>;
