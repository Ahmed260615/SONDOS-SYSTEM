export const RETURN_REASONS = ["عيب في القطعة", "مش بتتباع في الستور", "محتاجين المقاس ده في المصنع", "سبب تاني"];

export const TRANSFER_STATUS: Record<string, [string, "ok" | "warn" | "bad" | undefined]> = {
  draft: ["بيتجهز", undefined],
  in_transit: ["في الطريق", "warn"],
  received: ["وصل كامل", "ok"],
  received_with_diff: ["وصل بعجز", "bad"],
  cancelled: ["اتلغى", undefined],
};
