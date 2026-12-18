import { redirect } from "next/navigation";
export const fail = (path: string, msg: string): never => redirect(path + (path.includes("?") ? "&" : "?") + "err=" + encodeURIComponent(msg));
export const done = (path: string, msg: string): never => redirect(path + (path.includes("?") ? "&" : "?") + "ok=" + encodeURIComponent(msg));
