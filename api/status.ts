import { handle } from "../server/hunt.js";

export default { fetch: (request: Request) => handle(request, "status") };
