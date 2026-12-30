package com.example.vehiclefit;

import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.webmvc.test.autoconfigure.WebMvcTest;
import org.springframework.context.annotation.Import;
import org.springframework.test.web.servlet.MockMvc;

import static org.hamcrest.Matchers.contains;
import static org.hamcrest.Matchers.hasItem;
import static org.hamcrest.Matchers.hasSize;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

@WebMvcTest(VehicleController.class)
@Import(CatalogService.class)
class VehicleControllerTest {

    @Autowired
    private MockMvc mockMvc;

    @Test
    void optionsWithoutParamsReturnsYearsDescending() throws Exception {
        mockMvc.perform(get("/api/options"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$[0]").value("2025"))
                .andExpect(jsonPath("$", hasItem("2016")))
                .andExpect(jsonPath("$", hasSize(10)));
    }

    @Test
    void optionsWithYearReturnsMatchingMakes() throws Exception {
        mockMvc.perform(get("/api/options").param("year", "2024"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$", contains("Ford", "Honda", "Mazda", "Rivian", "Subaru", "Tesla", "Toyota")));
    }

    @Test
    void optionsWithYearAndMakeReturnsModels() throws Exception {
        mockMvc.perform(get("/api/options")
                        .param("year", "2022")
                        .param("make", "Honda"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$", contains("Civic", "CR-V", "Odyssey")));
    }

    @Test
    void optionsReturnsTrimsWhenRequired() throws Exception {
        mockMvc.perform(get("/api/options")
                        .param("year", "2023")
                        .param("make", "Toyota")
                        .param("model", "RAV4"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$", contains("Gas", "Hybrid")));
    }

    @Test
    void optionsReturnsEmptyListWhenNoTrimNeeded() throws Exception {
        mockMvc.perform(get("/api/options")
                        .param("year", "2023")
                        .param("make", "Toyota")
                        .param("model", "Camry"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$", hasSize(0)));
    }

    @Test
    void optionsReturnsEmptyListForUnknownVehicle() throws Exception {
        mockMvc.perform(get("/api/options")
                        .param("year", "2023")
                        .param("make", "DeLorean")
                        .param("model", "DMC-12"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$", hasSize(0)));
    }

    @Test
    void optionsRejectsOutOfOrderParams() throws Exception {
        mockMvc.perform(get("/api/options").param("make", "Toyota"))
                .andExpect(status().isBadRequest());

        mockMvc.perform(get("/api/options")
                        .param("year", "2023")
                        .param("model", "Camry"))
                .andExpect(status().isBadRequest());
    }

    @Test
    void optionsRejectsNonNumericYear() throws Exception {
        mockMvc.perform(get("/api/options").param("year", "abc"))
                .andExpect(status().isBadRequest());
    }

    @Test
    void fitReturnsCoveredWithProductsWhenTrimMatches() throws Exception {
        mockMvc.perform(get("/api/fit")
                        .param("year", "2023")
                        .param("make", "Toyota")
                        .param("model", "RAV4")
                        .param("trim", "Hybrid"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.covered").value(true))
                .andExpect(jsonPath("$.products", hasSize(2)))
                .andExpect(jsonPath("$.products[0].sku").value("MAT-AW-001"));
    }

    @Test
    void fitReturnsCoveredWithoutTrimWhenNoTrimNeeded() throws Exception {
        mockMvc.perform(get("/api/fit")
                        .param("year", "2023")
                        .param("make", "Toyota")
                        .param("model", "Camry"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.covered").value(true))
                .andExpect(jsonPath("$.products", hasSize(2)));
    }

    @Test
    void fitReturnsNotCoveredForUncoveredVehicle() throws Exception {
        mockMvc.perform(get("/api/fit")
                        .param("year", "2023")
                        .param("make", "Mazda")
                        .param("model", "Miata"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.covered").value(false))
                .andExpect(jsonPath("$.products", hasSize(0)));
    }

    @Test
    void fitReturnsNotCoveredForUnknownVehicle() throws Exception {
        mockMvc.perform(get("/api/fit")
                        .param("year", "2010")
                        .param("make", "Toyota")
                        .param("model", "RAV4"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.covered").value(false))
                .andExpect(jsonPath("$.products", hasSize(0)));
    }

    @Test
    void fitRejectsMissingOrInvalidTrimWhenRequired() throws Exception {
        mockMvc.perform(get("/api/fit")
                        .param("year", "2023")
                        .param("make", "Toyota")
                        .param("model", "RAV4"))
                .andExpect(status().isBadRequest());

        mockMvc.perform(get("/api/fit")
                        .param("year", "2023")
                        .param("make", "Toyota")
                        .param("model", "RAV4")
                        .param("trim", "Diesel"))
                .andExpect(status().isBadRequest());
    }

    @Test
    void fitRejectsNonNumericYear() throws Exception {
        mockMvc.perform(get("/api/fit")
                        .param("year", "twenty")
                        .param("make", "Toyota")
                        .param("model", "Camry"))
                .andExpect(status().isBadRequest());
    }

    @Test
    void matchingIgnoresCaseForMakeModelAndTrim() throws Exception {
        mockMvc.perform(get("/api/options")
                        .param("year", "2023")
                        .param("make", "tOyOtA")
                        .param("model", "rAv4"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$", contains("Gas", "Hybrid")));

        mockMvc.perform(get("/api/fit")
                        .param("year", "2023")
                        .param("make", "toyota")
                        .param("model", "rav4")
                        .param("trim", "HYBRID"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.covered").value(true))
                .andExpect(jsonPath("$.products", hasSize(2)));
    }

    @Test
    void searchMatchesYearAndModelIgnoringCaseSpacesAndHyphens() throws Exception {
        mockMvc.perform(get("/api/search").param("q", "2021 crv"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$", hasSize(1)))
                .andExpect(jsonPath("$[0].year").value(2021))
                .andExpect(jsonPath("$[0].make").value("Honda"))
                .andExpect(jsonPath("$[0].model").value("CR-V"))
                .andExpect(jsonPath("$[0].trims", contains("Gas", "Hybrid")))
                .andExpect(jsonPath("$[0].covered").value(true));

        mockMvc.perform(get("/api/search").param("q", "2023 rav 4"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$[0].model").value("RAV4"));

        mockMvc.perform(get("/api/search").param("q", "2023 f 150"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$[0].model").value("F-150"));
    }

    @Test
    void searchWithoutYearReturnsRecentYearsCappedAtEight() throws Exception {
        mockMvc.perform(get("/api/search").param("q", "crv"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$", hasSize(6)))
                .andExpect(jsonPath("$[0].year").value(2022))
                .andExpect(jsonPath("$[5].year").value(2017));
    }

    @Test
    void searchReturnsEmptyForBlankUnknownOrVinInput() throws Exception {
        mockMvc.perform(get("/api/search").param("q", "   "))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$", hasSize(0)));

        mockMvc.perform(get("/api/search").param("q", "2023 lamborghini"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$", hasSize(0)));

        mockMvc.perform(get("/api/search").param("q", "2T3BWRFV8NW123456"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$", hasSize(0)));
    }
}
