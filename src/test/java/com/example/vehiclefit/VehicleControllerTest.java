package com.example.vehiclefit;
import com.example.vehiclefit.validation.*;
import com.example.vehiclefit.dto.*;
import com.example.vehiclefit.model.*;

import com.example.vehiclefit.controller.*;
import com.example.vehiclefit.repository.*;
import com.example.vehiclefit.service.*;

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
                .andExpect(jsonPath("$[0]").value("2026"))
                .andExpect(jsonPath("$", hasItem("2016")))
                .andExpect(jsonPath("$", hasSize(11)));
    }

    @Test
    void optionsWithYearReturnsMatchingMakes() throws Exception {
        mockMvc.perform(get("/api/options").param("year", "2024"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$", contains("Ferrari", "Ford", "Honda", "Hyundai", "Jeep", "Kia", "Lotus",
                        "Mazda", "Rivian", "Subaru", "Tesla", "Toyota", "Volkswagen")));
    }

    @Test
    void optionsWithYearAndMakeReturnsModels() throws Exception {
        mockMvc.perform(get("/api/options")
                        .param("year", "2022")
                        .param("make", "Honda"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$", contains("Accord", "Civic", "CR-V", "Odyssey")));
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
                .andExpect(jsonPath("$.products", hasSize(4)))
                .andExpect(jsonPath("$.products[0].sku").value("MAT-CABIN-2"))
                .andExpect(jsonPath("$.layout.seats", contains(2, 3)))
                .andExpect(jsonPath("$.layout.tail").value("cargo"));
    }

    @Test
    void fitReturnsCoveredWithoutTrimWhenNoTrimNeeded() throws Exception {
        mockMvc.perform(get("/api/fit")
                        .param("year", "2023")
                        .param("make", "Toyota")
                        .param("model", "Camry"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.covered").value(true))
                .andExpect(jsonPath("$.products", hasSize(4)));
    }

    @Test
    void fitReturnsNotCoveredForUncoveredVehicle() throws Exception {
        mockMvc.perform(get("/api/fit")
                        .param("year", "2023")
                        .param("make", "Ferrari")
                        .param("model", "Roma"))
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
                .andExpect(jsonPath("$.products", hasSize(4)));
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

    @Test
    void fitProductsAndLayoutChangeWithSeating() throws Exception {
        mockMvc.perform(get("/api/fit")
                        .param("year", "2023")
                        .param("make", "Tesla")
                        .param("model", "Model Y")
                        .param("trim", "5-Seat"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.layout.seats", contains(2, 3)))
                .andExpect(jsonPath("$.products[*].name", contains("Full Cabin Set", "Front Row Mats", "Second Row Mat", "Cargo Liner")));

        mockMvc.perform(get("/api/fit")
                        .param("year", "2023")
                        .param("make", "Tesla")
                        .param("model", "Model Y")
                        .param("trim", "7-Seat"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.layout.seats", contains(2, 3, 2)))
                .andExpect(jsonPath("$.products[0].zones", contains("row1", "row2", "row3")))
                .andExpect(jsonPath("$.products[*].name",
                        contains("Full Cabin Set", "Front Row Mats", "Second Row Mat", "Third Row Mat", "Cargo Liner")));
    }

    @Test
    void fitForSingleRowTruckOffersOnlyFrontMats() throws Exception {
        mockMvc.perform(get("/api/fit")
                        .param("year", "2022")
                        .param("make", "Ford")
                        .param("model", "F-150")
                        .param("trim", "Regular Cab"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.layout.tail").value("bed"))
                .andExpect(jsonPath("$.products[*].name", contains("Front Row Mats")));
    }

    @Test
    void searchUnderstandsShortYearsNicknamesAndTrims() throws Exception {
        mockMvc.perform(get("/api/search").param("q", "crv 21"))
                .andExpect(jsonPath("$", hasSize(1)))
                .andExpect(jsonPath("$[0].year").value(2021))
                .andExpect(jsonPath("$[0].model").value("CR-V"));

        mockMvc.perform(get("/api/search").param("q", "mx5"))
                .andExpect(jsonPath("$[0].model").value("MX-5 Miata"));

        mockMvc.perform(get("/api/search").param("q", "2022 f150 supercrew"))
                .andExpect(jsonPath("$", hasSize(1)))
                .andExpect(jsonPath("$[0].trim").value("SuperCrew"));

        // 17 characters without spaces, but not a VIN
        mockMvc.perform(get("/api/search").param("q", "2022 hyundai tucson"))
                .andExpect(jsonPath("$", hasSize(1)))
                .andExpect(jsonPath("$[0].model").value("Tucson"));
    }

    @Test
    void searchByMakeShowsEveryModelBeforeOlderYears() throws Exception {
        mockMvc.perform(get("/api/search").param("q", "honda"))
                .andExpect(jsonPath("$", hasSize(8)))
                .andExpect(jsonPath("$[*].model", hasItem("Accord")))
                .andExpect(jsonPath("$[*].model", hasItem("Civic")))
                .andExpect(jsonPath("$[*].model", hasItem("CR-V")))
                .andExpect(jsonPath("$[*].model", hasItem("Odyssey")));
    }

    @Test
    void fitReturnsRealSizeForTheChosenVersion() throws Exception {
        mockMvc.perform(get("/api/fit")
                        .param("year", "2022")
                        .param("make", "Jeep")
                        .param("model", "Wrangler")
                        .param("trim", "2-Door"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.layout.body").value("offroad"))
                .andExpect(jsonPath("$.layout.size.length").value(407));

        mockMvc.perform(get("/api/fit")
                        .param("year", "2022")
                        .param("make", "Jeep")
                        .param("model", "Wrangler")
                        .param("trim", "4-Door"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.layout.size.length").value(462));
    }
}
