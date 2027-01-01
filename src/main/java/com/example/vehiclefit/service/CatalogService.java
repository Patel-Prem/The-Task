package com.example.vehiclefit.service;
import com.example.vehiclefit.repository.*;
import com.example.vehiclefit.controller.*;
import com.example.vehiclefit.validation.*;
import com.example.vehiclefit.dto.*;
import com.example.vehiclefit.model.*;


import org.springframework.core.io.ClassPathResource;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.web.server.ResponseStatusException;
import tools.jackson.core.type.TypeReference;
import tools.jackson.databind.ObjectMapper;

import java.io.IOException;
import java.io.InputStream;
import java.io.UncheckedIOException;
import java.math.BigDecimal;
import java.time.Year;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.Comparator;
import java.util.List;
import java.util.Locale;
import java.util.Optional;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import java.util.stream.IntStream;

@Service
public class CatalogService {

    private static final int MAX_SEARCH_RESULTS = 8;
    private static final Pattern YEAR_TOKEN = Pattern.compile("\\b(19|20)\\d{2}\\b");
    private static final Pattern SHORT_YEAR_TOKEN = Pattern.compile("(?<=^|\\s)'?(\\d{2})(?=\\s|$)");
    // VINs never contain I, O or Q and end in digits, so "2022 hyundai tucson" (also 17 characters) is not one
    private static final Pattern VIN_LIKE = Pattern.compile("^[A-HJ-NPR-Za-hj-npr-z0-9]{13}\\d{4}$");

    private final List<Vehicle> vehicles;

    public CatalogService(ObjectMapper objectMapper) {
        ClassPathResource resource = new ClassPathResource("catalog.json");
        try (InputStream in = resource.getInputStream()) {
            this.vehicles = List.copyOf(objectMapper.readValue(in, new TypeReference<>() {}));
        } catch (IOException e) {
            throw new UncheckedIOException("Failed to load catalog.json", e);
        }
    }

    public List<String> getOptions(Integer year, String make, String model) {
        String cleanMake = blankToNull(make);
        String cleanModel = blankToNull(model);

        if (year == null && (cleanMake != null || cleanModel != null)) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "year is required when make or model is provided");
        }
        if (cleanMake == null && cleanModel != null) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "make is required when model is provided");
        }

        if (year == null) {
            return vehicles.stream()
                    .flatMapToInt(v -> IntStream.rangeClosed(v.yearFrom(), v.yearTo()))
                    .distinct()
                    .boxed()
                    .sorted(Comparator.reverseOrder())
                    .map(String::valueOf)
                    .toList();
        }

        if (cleanMake == null) {
            return vehicles.stream()
                    .filter(v -> v.includesYear(year))
                    .map(Vehicle::make)
                    .distinct()
                    .sorted(String.CASE_INSENSITIVE_ORDER)
                    .toList();
        }

        if (cleanModel == null) {
            return vehicles.stream()
                    .filter(v -> v.includesYear(year) && v.make().equalsIgnoreCase(cleanMake))
                    .map(Vehicle::model)
                    .distinct()
                    .sorted(String.CASE_INSENSITIVE_ORDER)
                    .toList();
        }

        return findVehicle(year, cleanMake, cleanModel)
                .map(Vehicle::trims)
                .orElse(List.of());
    }

    public FitResponse checkFit(int year, String make, String model, String trim) {
        String cleanMake = blankToNull(make);
        String cleanModel = blankToNull(model);
        String cleanTrim = blankToNull(trim);

        if (cleanMake == null || cleanModel == null) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "make and model are required");
        }

        Optional<Vehicle> match = findVehicle(year, cleanMake, cleanModel);
        if (match.isEmpty() || !match.get().covered()) {
            return FitResponse.notCovered();
        }

        Vehicle vehicle = match.get();
        String catalogTrim = null;
        if (!vehicle.trims().isEmpty()) {
            if (cleanTrim == null) {
                throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "trim is required for this vehicle");
            }
            catalogTrim = vehicle.trims().stream()
                    .filter(t -> t.equalsIgnoreCase(cleanTrim))
                    .findFirst()
                    .orElseThrow(() -> new ResponseStatusException(HttpStatus.BAD_REQUEST, "Unknown trim: " + cleanTrim));
        }

        CabinLayout layout = vehicle.layoutFor(catalogTrim);
        return new FitResponse(true, productsFor(layout), layout);
    }

    /** Sample products depend on the cabin: how many rows it has and what is behind them. */
    public static List<Product> productsFor(CabinLayout layout) {
        int rowCount = layout.seats().size();
        List<String> rows = IntStream.rangeClosed(1, rowCount).mapToObj(i -> "row" + i).toList();
        List<Product> products = new ArrayList<>();

        if (rowCount > 1) {
            products.add(new Product("MAT-CABIN-" + rowCount, "Full Cabin Set",
                    "Mats for all " + rowCount + " rows.",
                    new BigDecimal(rowCount == 2 ? "229.99" : "299.99"), rows));
        }
        products.add(new Product("MAT-FRONT", "Front Row Mats",
                rowCount > 1 ? "Just the driver and passenger side." : "Everything in front of the seats.",
                new BigDecimal("129.99"), List.of("row1")));
        if (rowCount > 1) {
            products.add(new Product("MAT-ROW2", "Second Row Mat",
                    "One piece for the second row.",
                    new BigDecimal("109.99"), List.of("row2")));
        }
        if (rowCount == 3) {
            products.add(new Product("MAT-ROW3", "Third Row Mat",
                    "One piece for the back seats.",
                    new BigDecimal("89.99"), List.of("row3")));
        }
        if ("cargo".equals(layout.tail())) {
            products.add(new Product("MAT-CARGO", "Cargo Liner",
                    "Raised edges to hold spills behind the seats.",
                    new BigDecimal("119.99"), List.of("cargo")));
        } else if ("trunk".equals(layout.tail())) {
            products.add(new Product("MAT-TRUNK", "Trunk Liner",
                    "Raised edges to hold spills in the trunk.",
                    new BigDecimal("109.99"), List.of("trunk")));
        }
        return List.copyOf(products);
    }

    public List<SearchResult> search(String query) {
        if (query == null || query.isBlank()) {
            return List.of();
        }
        String compact = query.replaceAll("\\s+", "");
        if (compact.length() < 2 || VIN_LIKE.matcher(compact).matches()) {
            return List.of();
        }

        Integer queryYear = null;
        String text = query;
        Matcher fullYear = YEAR_TOKEN.matcher(query);
        Matcher shortYear = SHORT_YEAR_TOKEN.matcher(query);
        if (fullYear.find()) {
            queryYear = Integer.parseInt(fullYear.group());
            text = cut(query, fullYear);
        } else if (shortYear.find() && isPlausibleShortYear(shortYear.group(1))) {
            queryYear = 2000 + Integer.parseInt(shortYear.group(1));
            text = cut(query, shortYear);
        }

        List<String> words = Arrays.stream(text.trim().split("\\s+"))
                .map(CatalogService::normalizeKey)
                .filter(word -> !word.isEmpty())
                .toList();
        if (words.isEmpty() && queryYear == null) {
            return List.of();
        }

        List<Vehicle> matches = vehicles.stream().filter(v -> matchesWords(v, words)).toList();
        String joinedWords = String.join("", words);

        // Newest year of every match first, then the next year of each, so one model can't fill the list
        List<SearchResult> results = new ArrayList<>();
        int longestRange = matches.stream().mapToInt(v -> v.yearTo() - v.yearFrom() + 1).max().orElse(0);
        for (int offset = 0; offset < (queryYear == null ? longestRange : 1); offset++) {
            for (Vehicle vehicle : matches) {
                int year = queryYear == null ? vehicle.yearTo() - offset : queryYear;
                if (vehicle.includesYear(year) && results.size() < MAX_SEARCH_RESULTS) {
                    results.add(new SearchResult(year, vehicle.make(), vehicle.model(), vehicle.trims(),
                            trimNamedIn(vehicle, joinedWords), vehicle.covered()));
                }
            }
        }
        return results;
    }

    private static boolean matchesWords(Vehicle vehicle, List<String> words) {
        String searchable = normalizeKey(vehicle.make() + vehicle.model()
                + " " + String.join(" ", vehicle.aliases())
                + " " + String.join(" ", vehicle.trims()));
        return words.stream().allMatch(searchable::contains);
    }

    private static String trimNamedIn(Vehicle vehicle, String joinedWords) {
        return vehicle.trims().stream()
                .filter(trim -> joinedWords.contains(normalizeKey(trim)))
                .findFirst()
                .orElse(null);
    }

    private static boolean isPlausibleShortYear(String twoDigits) {
        return 2000 + Integer.parseInt(twoDigits) <= Year.now().getValue() + 1;
    }

    private static String cut(String text, Matcher match) {
        return text.substring(0, match.start()) + " " + text.substring(match.end());
    }

    public Optional<Vehicle> findVehicleNormalized(int year, String make, String model) {
        String targetMake = normalizeKey(make);
        String targetModel = normalizeKey(model);
        return vehicles.stream()
                .filter(v -> v.includesYear(year)
                        && normalizeKey(v.make()).equals(targetMake)
                        && (normalizeKey(v.model()).equals(targetModel)
                        || v.aliases().stream().anyMatch(alias -> normalizeKey(alias).equals(targetModel))))
                .findFirst();
    }

    public static String normalizeKey(String value) {
        if (value == null) {
            return "";
        }
        return value.toLowerCase(Locale.ROOT).replaceAll("[\\s-]+", "");
    }

    private Optional<Vehicle> findVehicle(int year, String make, String model) {
        return vehicles.stream()
                .filter(v -> v.includesYear(year)
                        && v.make().equalsIgnoreCase(make)
                        && v.model().equalsIgnoreCase(model))
                .findFirst();
    }

    private static String blankToNull(String value) {
        if (value == null || value.isBlank()) {
            return null;
        }
        return value.trim();
    }
}
