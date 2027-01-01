package com.example.vehiclefit;
import com.example.vehiclefit.validation.*;
import com.example.vehiclefit.dto.*;
import com.example.vehiclefit.model.*;

import com.example.vehiclefit.controller.*;
import com.example.vehiclefit.repository.*;
import com.example.vehiclefit.service.*;

import org.junit.jupiter.api.Test;
import tools.jackson.core.type.TypeReference;
import tools.jackson.databind.json.JsonMapper;

import java.io.InputStream;
import java.util.ArrayList;
import java.util.List;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertTrue;

class CatalogDataTest {

    @Test
    void everyCoveredVersionCanBeDrawn() throws Exception {
        List<Vehicle> vehicles;
        try (InputStream in = getClass().getResourceAsStream("/catalog.json")) {
            vehicles = JsonMapper.builder().build().readValue(in, new TypeReference<List<Vehicle>>() {});
        }

        for (Vehicle vehicle : vehicles.stream().filter(Vehicle::covered).toList()) {
            assertTrue(vehicle.trims().containsAll(vehicle.seatsByTrim().keySet()), vehicle.model());
            assertTrue(vehicle.trims().containsAll(vehicle.sizeByTrim().keySet()), vehicle.model());

            List<String> versions = new ArrayList<>(vehicle.trims());
            if (versions.isEmpty()) {
                versions.add(null);
            }
            for (String trim : versions) {
                CabinLayout layout = vehicle.layoutFor(trim);
                String name = vehicle.model() + " " + trim;
                assertFalse(layout.seats().isEmpty(), name);
                assertNotNull(layout.body(), name);
                assertNotNull(layout.size(), name);
                assertTrue(layout.size().length() > layout.size().frontOverhang() + layout.size().wheelbase(), name);
                assertTrue("bed".equals(layout.tail()) == (layout.size().bed() != null), name);
                assertTrue(layout.size().height() > layout.size().beltline(), name);
                assertTrue(layout.size().beltline() > 0 && layout.size().roofWidth() > 0, name);
                assertTrue(layout.size().glass() != null || "convertible".equals(layout.body()), name);
            }
        }
    }

    @Test
    void everyMatAreaCanBeBoughtOnItsOwn() {
        for (String tail : List.of("cargo", "trunk", "bed")) {
            for (List<Integer> seats : List.of(List.of(2), List.of(2, 3), List.of(2, 3, 2))) {
                List<String> areas = new ArrayList<>();
                for (int row = 1; row <= seats.size(); row++) {
                    areas.add("row" + row);
                }
                if (!"bed".equals(tail)) {
                    areas.add(tail);
                }

                List<String> soldAlone = CatalogService.productsFor(new CabinLayout(seats, tail, null, null)).stream()
                        .filter(product -> product.zones().size() == 1)
                        .map(product -> product.zones().get(0))
                        .toList();
                assertEquals(areas, soldAlone, seats + " " + tail);
            }
        }
    }
}
