package com.example.vehiclefit;

import org.junit.jupiter.api.Test;
import tools.jackson.core.type.TypeReference;
import tools.jackson.databind.json.JsonMapper;

import java.io.InputStream;
import java.util.ArrayList;
import java.util.List;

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
            }
        }
    }
}
