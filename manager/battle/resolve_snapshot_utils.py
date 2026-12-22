import re


def _safe_int(value, default=0):
    try:
        return int(value)
    except Exception:
        return default


def _extract_step_aux_log_lines(trace_entry):
    rows = trace_entry.get("lines")
    if not isinstance(rows, list):
        rows = trace_entry.get("log_lines")
    if not isinstance(rows, list):
        return []

    aux = []
    seen = set()
    retaliation_tag = "\u88ab\u5f3e\u53cd\u5fdc"
    legacy_retaliation_fragment = "\u9672\uff6b\u8822\uff7e\u873f\uff86\uff8a\uff7f"
    for row in rows:
        if row is None:
            continue
        text_raw = str(row).strip()
        if not text_raw:
            continue
        text_plain = re.sub(r"<[^>]*>", " ", text_raw)
        text_plain = re.sub(r"\s+", " ", text_plain).strip()
        if not text_plain:
            continue

        is_match_headline = (" vs " in text_plain and "| " in text_plain)
        if is_match_headline:
            continue

        has_retaliation_tag = (
            text_plain.startswith(f"[{retaliation_tag}]")
            or (retaliation_tag in text_plain)
            or (legacy_retaliation_fragment in text_plain)
        )

        # Keep status/cost/damage detail style lines near each trace step.
        keep_line = (
            text_plain.startswith("[\u7d50\u679c]")
            or text_plain.startswith("[\u30b3\u30b9\u30c8]")
            or text_plain.startswith("[\u51fa\u8840]")
            or has_retaliation_tag
            or text_plain.startswith("\u5185\u8a33:")
            or ("\u5185\u8a33:" in text_plain)
            or ("\u30c0\u30e1\u30fc\u30b8" in text_plain)
            or ("\u4ed8\u4e0e" in text_plain)
            or ("\u89e3\u9664" in text_plain)
            # Backward compatibility for old persisted mojibake logs.
            or text_plain.startswith("[\u8fe5\uff76\u8af7\u72a0")
            or text_plain.startswith("[\u7e67\uff73\u7e67\uff79\u7e5d\u30fb")
            or ("\u8700\u30fb\uff68\uff73:" in text_plain)
            or ("\u7e5d\x80\u7e5d\uff61\u7e5d\uff7c\u7e67\uff78" in text_plain)
            or ("\u8709\uff79\u8b6b\u61ca\u2032" in text_plain)
        )
        if not keep_line:
            continue
        if text_plain in seen:
            continue
        seen.add(text_plain)
        aux.append(text_plain)
    return aux
