import type { Context } from "hono";

export const download = (c: Context, body: string, type: string, name: string) =>
  c.body(body, 200, { "Content-Type": `${type}; charset=utf-8`, "Content-Disposition": `attachment; filename="${name}"` });

/** Download routes keep their file-like URLs: /checkins/export.csv, /best/export.kml … */
export const exportRoute = (section: string, fmts: string) => `/${section}/:file{export\\.(?:${fmts})}`;
export const fmtOf = (c: Context) => c.req.param("file")!.split(".")[1];
