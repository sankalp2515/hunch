import { handle } from "../server/hunt";

export const config = { runtime: "nodejs", maxDuration: 30 };
export default { fetch: (request: Request) => handle(request, "fresh") };
