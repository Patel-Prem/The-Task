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
import java.util.Comparator;
import java.util.List;
import java.util.Optional;
import java.util.stream.IntStream;

@Service
public class CatalogService {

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
