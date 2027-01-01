package com.example.vehiclefit.controller;
import com.example.vehiclefit.validation.*;
import com.example.vehiclefit.dto.*;
import com.example.vehiclefit.model.*;

import com.example.vehiclefit.repository.*;
import com.example.vehiclefit.service.*;

import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Optional;
import java.util.regex.Pattern;

@RestController
@RequestMapping("/api/vin")
public class VinController {

    private static final Pattern VIN_PATTERN = Pattern.compile("^[A-HJ-NPR-Z0-9]{17}$");

    private final VinClient vinClient;
    private final CatalogService catalogService;

    public VinController(VinClient vinClient, CatalogService catalogService) {
        this.vinClient = vinClient;
        this.catalogService = catalogService;
    }

    @PostMapping
    public ResponseEntity<?> decodeVin(@RequestBody(required = false) VinRequest body) {
        String normalizedVin = normalizeVin(body == null ? null : body.vin());
        if (normalizedVin == null || !VIN_PATTERN.matcher(normalizedVin).matches()) {
            return ResponseEntity.status(HttpStatus.BAD_REQUEST)
                    .body(Map.of("message", "Please enter a valid 17-character VIN (letters I, O, and Q are not allowed)."));
        }

        Optional<VinDecodeResult> decodedOpt;
        try {
            decodedOpt = vinClient.decode(normalizedVin);
        } catch (VinClient.VinLookupException ex) {
            return ResponseEntity.status(HttpStatus.BAD_GATEWAY)
                    .body(Map.of("message", "VIN lookup is temporarily unavailable. Please use the dropdowns below."));
        }

        if (decodedOpt.isEmpty()) {
            return ResponseEntity.status(HttpStatus.BAD_REQUEST)
                    .body(Map.of("message", "Could not decode that VIN. Double-check the characters or use the dropdowns below."));
        }

        VinDecodeResult decoded = decodedOpt.get();
        Optional<Vehicle> catalogMatch = catalogService.findVehicleNormalized(
                decoded.year(), decoded.make(), decoded.model()
        );

        if (catalogMatch.isEmpty()) {
            return ResponseEntity.ok(new VinDecodeResponse(
                    "UNKNOWN",
                    decoded.year(),
                    decoded.make(),
                    decoded.model(),
                    decoded.trim(),
                    List.of(),
                    List.of()
            ));
        }

        Vehicle vehicle = catalogMatch.get();
        if (!vehicle.covered()) {
            return ResponseEntity.ok(new VinDecodeResponse(
                    "NOT_COVERED",
                    decoded.year(),
                    vehicle.make(),
                    vehicle.model(),
                    null,
                    List.of(),
                    List.of()
            ));
        }

        if (vehicle.trims().isEmpty()) {
            return ResponseEntity.ok(new VinDecodeResponse(
                    "COVERED",
                    decoded.year(),
                    vehicle.make(),
                    vehicle.model(),
                    null,
                    List.of(),
                    CatalogService.productsFor(vehicle.layoutFor(null))
            ));
        }

        String matchedTrim = matchTrim(vehicle.trims(), decoded);
        if (matchedTrim == null) {
            return ResponseEntity.ok(new VinDecodeResponse(
                    "TRIM_REQUIRED",
                    decoded.year(),
                    vehicle.make(),
                    vehicle.model(),
                    null,
                    vehicle.trims(),
                    List.of()
            ));
        }

        return ResponseEntity.ok(new VinDecodeResponse(
                "COVERED",
                decoded.year(),
                vehicle.make(),
                vehicle.model(),
                matchedTrim,
                vehicle.trims(),
                CatalogService.productsFor(vehicle.layoutFor(matchedTrim))
        ));
    }

    static String matchTrim(List<String> catalogTrims, VinDecodeResult decoded) {
        // Powertrain: Gas vs Hybrid using ElectrificationLevel and FuelTypePrimary/Secondary
        boolean hasGasOrHybrid = containsNormalized(catalogTrims, "gas")
                || containsNormalized(catalogTrims, "hybrid");
        if (hasGasOrHybrid) {
            String detected = detectPowertrain(decoded);
            if (detected != null) {
                return findNormalized(catalogTrims, detected);
            }
        }

        // Truck cab: Regular Cab / SuperCab / SuperCrew using BodyCabType
        boolean hasCab = containsNormalized(catalogTrims, "regularcab")
                || containsNormalized(catalogTrims, "supercab")
                || containsNormalized(catalogTrims, "supercrew");
        if (hasCab) {
            String detected = detectCabType(decoded.bodyCabType());
            if (detected != null) {
                return findNormalized(catalogTrims, detected);
            }
        }

        // Seating: e.g. 5-Seat / 7-Seat / 8-Seat using Seats
        boolean hasSeating = catalogTrims.stream().anyMatch(t -> t.toLowerCase(Locale.ROOT).endsWith("-seat"));
        if (hasSeating && decoded.seats() != null) {
            String seats = decoded.seats().strip();
            if (seats.matches("\\d+")) {
                String match = findNormalized(catalogTrims, seats + "-Seat");
                if (match != null) {
                    return match;
                }
            }
        }

        // Exact normalized fallback against vPIC's Trim field (never fuzzy-guess)
        if (decoded.trim() != null) {
            String exact = findNormalized(catalogTrims, decoded.trim());
            if (exact != null) {
                return exact;
            }
        }

        return null;
    }

    private static String detectPowertrain(VinDecodeResult decoded) {
        String elec = lower(decoded.electrificationLevel());
        String fuelPrimary = lower(decoded.fuelTypePrimary());
        String fuelSecondary = lower(decoded.fuelTypeSecondary());

        if (elec.contains("hybrid") || elec.contains("hev") || elec.contains("phev")) {
            return "Hybrid";
        }
        if (fuelPrimary.contains("gasoline") && fuelSecondary.contains("electric")) {
            return "Hybrid";
        }
        if (elec.isEmpty() && fuelPrimary.contains("gasoline") && fuelSecondary.isEmpty()) {
            return "Gas";
        }
        return null;
    }

    private static String detectCabType(String rawCabType) {
        String cab = lower(rawCabType);
        if (cab.isEmpty() || cab.contains("not applicable")) {
            return null;
        }
        if (cab.contains("crew")) {
            return "SuperCrew";
        }
        if (cab.contains("extra") || cab.contains("super") || cab.contains("extended")
                || cab.contains("double") || cab.contains("quad") || cab.contains("king")) {
            return "SuperCab";
        }
        if (cab.startsWith("regular")) {
            return "Regular Cab";
        }
        return null;
    }

    private static String findNormalized(List<String> options, String candidate) {
        String target = CatalogService.normalizeKey(candidate);
        return options.stream()
                .filter(opt -> CatalogService.normalizeKey(opt).equals(target))
                .findFirst()
                .orElse(null);
    }

    private static boolean containsNormalized(List<String> options, String candidate) {
        return findNormalized(options, candidate) != null;
    }

    private static String normalizeVin(String raw) {
        if (raw == null) {
            return null;
        }
        String cleaned = raw.replaceAll("\\s+", "").toUpperCase(Locale.ROOT);
        return cleaned.isEmpty() ? null : cleaned;
    }

    private static String lower(String value) {
        return value == null ? "" : value.toLowerCase(Locale.ROOT);
    }

    public record VinRequest(String vin) {
    }
}
