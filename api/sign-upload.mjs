import handler from "../netlify/functions/sign-upload.mjs";

// Vercel: reaproveita a mesma função (Request -> Response).
export default { fetch: (request) => handler(request) };
