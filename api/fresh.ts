import { handle } from "../server/hunt.js";

export const maxDuration = 300;

export default { fetch: (request: Request) => handle(request, "fresh") };
