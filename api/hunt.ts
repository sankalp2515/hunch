import { handle } from "../server/hunt";

export const config = { runtime: "nodejs", maxDuration: 60 };
export default { fetch: (request: Request) => handle(request, "hunt") };
