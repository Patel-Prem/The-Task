package com.example.vehiclefit.service;
import com.example.vehiclefit.repository.*;
import com.example.vehiclefit.controller.*;
import com.example.vehiclefit.validation.*;
import com.example.vehiclefit.dto.*;
import com.example.vehiclefit.model.*;


import com.fasterxml.jackson.annotation.JsonProperty;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.client.SimpleClientHttpRequestFactory;
import org.springframework.stereotype.Component;
import org.springframework.web.client.RestClient;
import org.springframework.web.client.RestClientException;

import java.time.Duration;
import java.util.List;
import java.util.Optional;

@Component
public class VinClient {

    private final RestClient restClient;

    public VinClient(@Value("${VPIC_BASE_URL:https://vpic.nhtsa.dot.gov}") String baseUrl) {
        SimpleClientHttpRequestFactory factory = new SimpleClientHttpRequestFactory();
        factory.setConnectTimeout(Duration.ofSeconds(4));
        factory.setReadTimeout(Duration.ofSeconds(4));

        this.restClient = RestClient.builder()
                .baseUrl(baseUrl)
                .requestFactory(factory)
                .build();
    }

    public Optional<VinDecodeResult> decode(String vin) {
        try {
            VpicEnvelope envelope = restClient.get()
                    .uri("/api/vehicles/DecodeVinValues/{vin}?format=json", vin)
                    .retrieve()
                    .body(VpicEnvelope.class);

            if (envelope == null || envelope.results() == null || envelope.results().isEmpty()) {
                return Optional.empty();
            }

            VpicRow row = envelope.results().get(0);
            Integer year = parseYear(row.modelYear());
            String make = clean(row.make());
            String model = clean(row.model());

            if (year == null || make == null || model == null) {
                return Optional.empty();
            }

            return Optional.of(new VinDecodeResult(
                    year,
                    make,
                    model,
                    clean(row.trim()),
                    clean(row.fuelTypePrimary()),
                    clean(row.fuelTypeSecondary()),
                    clean(row.electrificationLevel()),
                    clean(row.bodyCabType()),
                    clean(row.seats())
            ));
        } catch (RestClientException ex) {
            // Do not include the VIN or request URL in the exception message
            throw new VinLookupException("VIN lookup service is unavailable");
        }
    }

    private static Integer parseYear(String raw) {
        String cleaned = clean(raw);
        if (cleaned == null) {
            return null;
        }
        try {
            return Integer.parseInt(cleaned);
        } catch (NumberFormatException ex) {
            return null;
        }
    }

    private static String clean(String value) {
        if (value == null || value.isBlank()) {
            return null;
        }
        return value.strip();
    }

    record VpicEnvelope(@JsonProperty("Results") List<VpicRow> results) {
    }

    record VpicRow(
            @JsonProperty("ModelYear") String modelYear,
            @JsonProperty("Make") String make,
            @JsonProperty("Model") String model,
            @JsonProperty("Trim") String trim,
            @JsonProperty("FuelTypePrimary") String fuelTypePrimary,
            @JsonProperty("FuelTypeSecondary") String fuelTypeSecondary,
            @JsonProperty("ElectrificationLevel") String electrificationLevel,
            @JsonProperty("BodyCabType") String bodyCabType,
            @JsonProperty("Seats") String seats,
            @JsonProperty("ErrorCode") String errorCode
    ) {
    }

    public static class VinLookupException extends RuntimeException {
        public VinLookupException(String message) {
            super(message);
        }
    }
}
