// DAM Good Coffee's API: points, logins, events. Everything lives in _dam.js.
import { handler } from "./_core.js";
import { handle } from "./_dam.js";

export default handler((req, res) => handle(req, res));
