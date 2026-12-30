package com.example.vehiclefit;

import java.util.List;

/** {@code trim} is set only when the search text already named one, e.g. "f150 supercrew". */
public record SearchResult(
        int year,
        String make,
        String model,
        List<String> trims,
        String trim,
        boolean covered
) {
}
