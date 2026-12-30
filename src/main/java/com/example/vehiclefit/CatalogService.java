package com.example.vehiclefit;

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
import java.util.ArrayList;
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
    private static final Pattern VIN_LIKE = Pattern.compile("^[A-Za-z0-9]{17}$");

    private static final List<Product> SAMPLE_PRODUCTS = List.of(
            new Product("MAT-AW-001", "All-Weather Front & Rear Floor Mats", new BigDecimal("149.99")),
            new Product("MAT-CL-002", "Custom-Fit Cargo Liner", new BigDecimal("119.99"))
    );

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
            return new FitResponse(false, List.of());
        }

        Vehicle vehicle = match.get();
        if (!vehicle.trims().isEmpty()) {
            if (cleanTrim == null) {
                throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "trim is required for this vehicle");
            }
            boolean validTrim = vehicle.trims().stream().anyMatch(t -> t.equalsIgnoreCase(cleanTrim));
            if (!validTrim) {
                throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Unknown trim: " + cleanTrim);
            }
        }

        return new FitResponse(true, SAMPLE_PRODUCTS);
    }

    public List<Product> getSampleProducts() {
        return SAMPLE_PRODUCTS;
    }

    public List<SearchResult> search(String query) {
        if (query == null || query.isBlank()) {
            return List.of();
        }
        String compact = query.replaceAll("\\s+", "");
        if (compact.length() < 2 || VIN_LIKE.matcher(compact).matches()) {
            return List.of();
        }

        Matcher yearMatcher = YEAR_TOKEN.matcher(query);
        Integer queryYear = null;
        String textPart = query;
        if (yearMatcher.find()) {
            queryYear = Integer.parseInt(yearMatcher.group());
            textPart = query.substring(0, yearMatcher.start()) + " " + query.substring(yearMatcher.end());
        }

        String normalizedText = normalizeKey(textPart);
        if (normalizedText.isEmpty() && queryYear == null) {
            return List.of();
        }

        List<SearchResult> results = new ArrayList<>();
        for (Vehicle vehicle : vehicles) {
            String makeAndModel = normalizeKey(vehicle.make() + vehicle.model());
            if (!normalizedText.isEmpty() && !makeAndModel.contains(normalizedText)) {
                continue;
            }
            if (queryYear != null) {
                if (vehicle.includesYear(queryYear)) {
                    results.add(new SearchResult(queryYear, vehicle.make(), vehicle.model(), vehicle.trims(), vehicle.covered()));
                }
            } else {
                for (int y = vehicle.yearTo(); y >= vehicle.yearFrom() && results.size() < MAX_SEARCH_RESULTS; y--) {
                    results.add(new SearchResult(y, vehicle.make(), vehicle.model(), vehicle.trims(), vehicle.covered()));
                }
            }
            if (results.size() >= MAX_SEARCH_RESULTS) {
                break;
            }
        }
        return results.stream().limit(MAX_SEARCH_RESULTS).toList();
    }

    public Optional<Vehicle> findVehicleNormalized(int year, String make, String model) {
        String targetMake = normalizeKey(make);
        String targetModel = normalizeKey(model);
        return vehicles.stream()
                .filter(v -> v.includesYear(year)
                        && normalizeKey(v.make()).equals(targetMake)
                        && normalizeKey(v.model()).equals(targetModel))
                .findFirst();
    }

    static String normalizeKey(String value) {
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
