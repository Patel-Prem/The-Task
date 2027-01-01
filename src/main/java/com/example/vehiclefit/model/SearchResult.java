package com.example.vehiclefit.model;
import com.example.vehiclefit.repository.*;
import com.example.vehiclefit.service.*;
import com.example.vehiclefit.controller.*;
import com.example.vehiclefit.validation.*;
import com.example.vehiclefit.dto.*;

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
