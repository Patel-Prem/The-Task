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
import org.springframework.http.MediaType;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.web.servlet.MockMvc;

import java.util.Optional;

import static org.hamcrest.Matchers.contains;
import static org.hamcrest.Matchers.containsString;
import static org.hamcrest.Matchers.hasSize;
import static org.hamcrest.Matchers.not;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.content;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

@WebMvcTest(VinController.class)
@Import(CatalogService.class)
class VinControllerTest {

    @Autowired
    private MockMvc mockMvc;

    @MockitoBean
    private VinClient vinClient;

    @Test
    void rejectsInvalidVinWithoutCallingVpicOrEchoingVin() throws Exception {
        String badVin = "1234567890IOQ1234";

        mockMvc.perform(post("/api/vin")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"vin\":\"" + badVin + "\"}"))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.message").isNotEmpty())
                .andExpect(content().string(not(containsString(badVin))));

        verifyNoInteractions(vinClient);
    }

    @Test
    void acceptsLowercaseAndSpacedVin() throws Exception {
        // Based on live vPIC response for RAV4 Hybrid (Trim is "XLE Premium", NOT "Hybrid")
        when(vinClient.decode("2T3BWRFV8NW123456")).thenReturn(Optional.of(new VinDecodeResult(
                2022, "TOYOTA", "RAV4", "XLE Premium",
                "Gasoline", "Electric", "Strong HEV (Hybrid Electric Vehicle)", null, "5"
        )));

        mockMvc.perform(post("/api/vin")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"vin\":\"2t3b wrfv 8nw12 3456\"}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.status").value("COVERED"))
                .andExpect(jsonPath("$.year").value(2022))
                .andExpect(jsonPath("$.make").value("Toyota"))
                .andExpect(jsonPath("$.model").value("RAV4"))
                .andExpect(jsonPath("$.trim").value("Hybrid"))
                .andExpect(jsonPath("$.products", hasSize(4)));

        verify(vinClient).decode("2T3BWRFV8NW123456");
    }

    @Test
    void matchesGasRav4FromFuelTypeWhenElectrificationLevelIsBlank() throws Exception {
        // Based on live vPIC response for RAV4 Gas
        when(vinClient.decode("2T3F1RFV5NW123456")).thenReturn(Optional.of(new VinDecodeResult(
                2022, "TOYOTA", "RAV4", "LE",
                "Gasoline", null, null, null, "5"
        )));

        mockMvc.perform(post("/api/vin")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"vin\":\"2T3F1RFV5NW123456\"}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.status").value("COVERED"))
                .andExpect(jsonPath("$.trim").value("Gas"));
    }

    @Test
    void matchesFordCabTypesFromBodyCabType() throws Exception {
        // Based on live vPIC responses for F-150 cabs
        when(vinClient.decode("1FTFW1ED8MF123456")).thenReturn(Optional.of(new VinDecodeResult(
                2021, "FORD", "F-150", null,
                "Gasoline", "Electric", "HEV (Hybrid Electric Vehicle) - Level Unknown",
                "Crew/Super Crew/Crew Max", null
        )));
        when(vinClient.decode("1FTMF1CB0MK123456")).thenReturn(Optional.of(new VinDecodeResult(
                2021, "FORD", "F-150", null,
                "Gasoline", null, null, "Regular", null
        )));
        when(vinClient.decode("1FTEX1CB0MK123456")).thenReturn(Optional.of(new VinDecodeResult(
                2021, "FORD", "F-150", null,
                "Gasoline", null, null, "Extra/Super/Quad/Double/King/Extended", null
        )));

        mockMvc.perform(post("/api/vin")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"vin\":\"1FTFW1ED8MF123456\"}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.status").value("COVERED"))
                .andExpect(jsonPath("$.trim").value("SuperCrew"));

        mockMvc.perform(post("/api/vin")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"vin\":\"1FTMF1CB0MK123456\"}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.status").value("COVERED"))
                .andExpect(jsonPath("$.trim").value("Regular Cab"));

        mockMvc.perform(post("/api/vin")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"vin\":\"1FTEX1CB0MK123456\"}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.status").value("COVERED"))
                .andExpect(jsonPath("$.trim").value("SuperCab"));
    }

    @Test
    void matchesTeslaSeatsAndReturnsTrimRequiredWhenOdysseySeatsMissing() throws Exception {
        // Based on live vPIC response for Tesla Model Y (Seats = "5")
        when(vinClient.decode("7SAYGDEE5NF123456")).thenReturn(Optional.of(new VinDecodeResult(
                2022, "TESLA", "Model Y", null,
                "Electric", null, "BEV (Battery Electric Vehicle)", null, "5"
        )));
        // Based on live vPIC response for Honda Odyssey (Seats blank, Trim = "Touring")
        when(vinClient.decode("5FNRL6H8XTB123456")).thenReturn(Optional.of(new VinDecodeResult(
                2025, "HONDA", "Odyssey", "Touring",
                "Gasoline", null, null, null, null
        )));

        mockMvc.perform(post("/api/vin")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"vin\":\"7SAYGDEE5NF123456\"}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.status").value("COVERED"))
                .andExpect(jsonPath("$.trim").value("5-Seat"));

        mockMvc.perform(post("/api/vin")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"vin\":\"5FNRL6H8XTB123456\"}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.status").value("TRIM_REQUIRED"))
                .andExpect(jsonPath("$.trims", contains("7-Seat", "8-Seat")));
    }

    @Test
    void returnsTrimRequiredWhenPowertrainIsUnclear() throws Exception {
        when(vinClient.decode("2T3F1RFV5NW999999")).thenReturn(Optional.of(new VinDecodeResult(
                2022, "TOYOTA", "RAV4", "XLE",
                null, null, null, null, "5"
        )));

        mockMvc.perform(post("/api/vin")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"vin\":\"2T3F1RFV5NW999999\"}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.status").value("TRIM_REQUIRED"))
                .andExpect(jsonPath("$.trims", contains("Gas", "Hybrid")));
    }

    @Test
    void returnsNotCoveredAndUnknownVehiclesProperly() throws Exception {
        when(vinClient.decode("ZFF98RNA8N0000001")).thenReturn(Optional.of(new VinDecodeResult(
                2022, "FERRARI", "Roma", null,
                "Gasoline", null, null, null, "4"
        )));
        when(vinClient.decode("ZPBUA1ZL8NLA00001")).thenReturn(Optional.of(new VinDecodeResult(
                2022, "LAMBORGHINI", "Urus", "Base",
                "Gasoline", null, null, null, "5"
        )));

        mockMvc.perform(post("/api/vin")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"vin\":\"ZFF98RNA8N0000001\"}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.status").value("NOT_COVERED"))
                .andExpect(jsonPath("$.make").value("Ferrari"))
                .andExpect(jsonPath("$.model").value("Roma"));

        mockMvc.perform(post("/api/vin")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"vin\":\"ZPBUA1ZL8NLA00001\"}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.status").value("UNKNOWN"))
                .andExpect(jsonPath("$.year").value(2022))
                .andExpect(jsonPath("$.make").value("LAMBORGHINI"))
                .andExpect(jsonPath("$.model").value("Urus"))
                .andExpect(jsonPath("$.trim").value("Base"));
    }

    @Test
    void matchesModelByAliasWhenVpicNamesItDifferently() throws Exception {
        // Live vPIC returns "MX-5" for the Mazda MX-5 Miata
        when(vinClient.decode("JM1NDAM79N0123456")).thenReturn(Optional.of(new VinDecodeResult(
                2022, "MAZDA", "MX-5", "Grand Touring",
                "Gasoline", null, null, "Not Applicable", "2"
        )));

        mockMvc.perform(post("/api/vin")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"vin\":\"JM1NDAM79N0123456\"}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.status").value("COVERED"))
                .andExpect(jsonPath("$.model").value("MX-5 Miata"))
                .andExpect(jsonPath("$.products", hasSize(2)));
    }

    @Test
    void returnsBadGatewayWhenVpicIsUnavailableWithoutEchoingVin() throws Exception {
        String vin = "2T3BWRFV8NW123456";
        when(vinClient.decode(vin)).thenThrow(new VinClient.VinLookupException("down"));

        mockMvc.perform(post("/api/vin")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"vin\":\"" + vin + "\"}"))
                .andExpect(status().isBadGateway())
                .andExpect(jsonPath("$.message").isNotEmpty())
                .andExpect(content().string(not(containsString(vin))));
    }
}
