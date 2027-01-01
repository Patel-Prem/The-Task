package com.example.vehiclefit;
import com.example.vehiclefit.validation.*;
import com.example.vehiclefit.dto.*;
import com.example.vehiclefit.model.*;

import com.example.vehiclefit.controller.*;
import com.example.vehiclefit.repository.*;
import com.example.vehiclefit.service.*;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.MockMvc;

import java.time.Year;
import java.util.List;

import static org.assertj.core.api.Assertions.assertThat;
import static org.hamcrest.Matchers.containsString;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

@SpringBootTest
@AutoConfigureMockMvc
class VehicleRequestControllerTest {

    @Autowired
    private MockMvc mockMvc;

    @Autowired
    private VehicleRequestRepository repository;

    @BeforeEach
    void setUp() {
        repository.deleteAll();
    }

    @Test
    void validRequestIsSavedWithoutTrim() throws Exception {
        String body = """
                {
                  "year": 2024,
                  "make": "Mazda",
                  "model": "Miata",
                  "trim": "   ",
                  "email": "alex@example.com"
                }
                """;

        mockMvc.perform(post("/api/requests")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(body))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.id").isNumber())
                .andExpect(jsonPath("$.message").value("Request saved"))
                .andExpect(jsonPath("$.email").doesNotExist());

        List<VehicleRequest> saved = repository.findAll();
        assertThat(saved).hasSize(1);
        assertThat(saved.get(0).getYear()).isEqualTo(2024);
        assertThat(saved.get(0).getMake()).isEqualTo("Mazda");
        assertThat(saved.get(0).getModel()).isEqualTo("Miata");
        assertThat(saved.get(0).getTrim()).isNull();
        assertThat(saved.get(0).getEmail()).isEqualTo("alex@example.com");
        assertThat(saved.get(0).getCreatedAt()).isNotNull();
    }

    @Test
    void validRequestWithTrimIsSaved() throws Exception {
        String body = """
                {
                  "year": 2024,
                  "make": "Rivian",
                  "model": "R1T",
                  "trim": "Dual-Motor",
                  "email": "driver@example.org"
                }
                """;

        mockMvc.perform(post("/api/requests")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(body))
                .andExpect(status().isCreated());

        List<VehicleRequest> saved = repository.findAll();
        assertThat(saved).hasSize(1);
        assertThat(saved.get(0).getTrim()).isEqualTo("Dual-Motor");
    }

    @Test
    void validRequestWithSurroundingSpacesInEmailIsSavedTrimmed() throws Exception {
        String body = """
                {
                  "year": 2024,
                  "make": "  Mazda  ",
                  "model": "  Miata  ",
                  "email": "  alex@example.com  "
                }
                """;

        mockMvc.perform(post("/api/requests")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(body))
                .andExpect(status().isCreated());

        List<VehicleRequest> saved = repository.findAll();
        assertThat(saved).hasSize(1);
        assertThat(saved.get(0).getMake()).isEqualTo("Mazda");
        assertThat(saved.get(0).getModel()).isEqualTo("Miata");
        assertThat(saved.get(0).getEmail()).isEqualTo("alex@example.com");
    }

    @Test
    void missingRequiredFieldsReturns400WithFieldMessages() throws Exception {
        String body = """
                {
                  "model": "   "
                }
                """;

        mockMvc.perform(post("/api/requests")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(body))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.year").isNotEmpty())
                .andExpect(jsonPath("$.make").isNotEmpty())
                .andExpect(jsonPath("$.model").isNotEmpty())
                .andExpect(jsonPath("$.email").isNotEmpty());

        assertThat(repository.findAll()).isEmpty();
    }

    @Test
    void badEmailReturns400() throws Exception {
        String body = """
                {
                  "year": 2024,
                  "make": "Mazda",
                  "model": "Miata",
                  "email": "not-an-email"
                }
                """;

        mockMvc.perform(post("/api/requests")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(body))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.email").isNotEmpty());

        assertThat(repository.findAll()).isEmpty();
    }

    @Test
    void emailWithoutDotInDomainReturns400() throws Exception {
        String body = """
                {
                  "year": 2024,
                  "make": "Mazda",
                  "model": "Miata",
                  "email": "a@b"
                }
                """;

        mockMvc.perform(post("/api/requests")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(body))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.email").isNotEmpty());

        assertThat(repository.findAll()).isEmpty();
    }

    @Test
    void outOfRangeYearReturns400WithDynamicMessage() throws Exception {
        int maxYear = Year.now().getValue() + 1;
        String tooLow = """
                {
                  "year": 1979,
                  "make": "Mazda",
                  "model": "Miata",
                  "email": "alex@example.com"
                }
                """;
        String tooHigh = """
                {
                  "year": %d,
                  "make": "Mazda",
                  "model": "Miata",
                  "email": "alex@example.com"
                }
                """.formatted(maxYear + 1);

        mockMvc.perform(post("/api/requests")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(tooLow))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.year", containsString(String.valueOf(maxYear))));

        mockMvc.perform(post("/api/requests")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(tooHigh))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.year", containsString(String.valueOf(maxYear))));
    }

    @Test
    void overLengthMakeReturns400() throws Exception {
        String body = """
                {
                  "year": 2024,
                  "make": "%s",
                  "model": "Miata",
                  "email": "alex@example.com"
                }
                """.formatted("A".repeat(61));

        mockMvc.perform(post("/api/requests")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(body))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.make").isNotEmpty());
    }

    @Test
    void nonNumericYearReturns400() throws Exception {
        String body = """
                {
                  "year": "abc",
                  "make": "Mazda",
                  "model": "Miata",
                  "email": "alex@example.com"
                }
                """;

        mockMvc.perform(post("/api/requests")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(body))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.request").isNotEmpty());
    }

    @Test
    void malformedJsonReturns400() throws Exception {
        mockMvc.perform(post("/api/requests")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{not valid json"))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.request").isNotEmpty());
    }

    @Test
    void getRequestsEndpointIsNotExposed() throws Exception {
        mockMvc.perform(get("/api/requests"))
                .andExpect(status().isMethodNotAllowed());
    }
}
