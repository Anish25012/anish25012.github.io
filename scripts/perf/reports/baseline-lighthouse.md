# Lighthouse: baseline

Median of 3 runs each.

| Page · preset | Performance | Accessibility | Best practices | SEO | FCP (ms) | LCP (ms) | TBT (ms) | CLS | Speed index (ms) | Transfer (KB) |
|---|---|---|---|---|---|---|---|---|---|---|
| site · mobile | 36 | 96 | 100 | 100 | 1202 | 51672 | 15204 | 0 | 10119 | 10128 |
| site · desktop | 38 | 96 | 100 | 100 | 478 | 7458 | 4411 | 0.014 | 3076 | 10128 |
| plain page · mobile | 56 | 100 | 100 | 100 | 1201 | 3976 | 3678 | 0 | 4172 | 503 |
| plain page · desktop | 80 | 100 | 100 | 100 | 435 | 782 | 429 | 0.014 | 1189 | 503 |

Failed audits:
- site · mobile: color-contrast: Background and foreground colors do not have a sufficient contrast ratio.
- site · desktop: color-contrast: Background and foreground colors do not have a sufficient contrast ratio.
- plain page · mobile: label-content-name-mismatch: Elements with visible text labels do not have matching accessible names.
- plain page · desktop: label-content-name-mismatch: Elements with visible text labels do not have matching accessible names.
