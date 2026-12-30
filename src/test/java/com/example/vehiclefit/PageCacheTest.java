package com.example.vehiclefit;

import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.webmvc.test.autoconfigure.WebMvcTest;
import org.springframework.test.context.TestPropertySource;
import org.springframework.test.web.servlet.MockMvc;

import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.header;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/** Uses the real settings file, because the one in src/test/resources replaces it in other tests. */
@WebMvcTest(VersionController.class)
@TestPropertySource("file:src/main/resources/application.properties")
class PageCacheTest {

    @Autowired
    private MockMvc mockMvc;

    @Test
    void returningVisitorsAlwaysGetTheCurrentPage() throws Exception {
        for (String file : new String[]{"/index.html", "/app.js", "/styles.css"}) {
            mockMvc.perform(get(file).header("If-Modified-Since", "Fri, 31 Dec 2100 00:00:00 GMT"))
                    .andExpect(status().isOk())
                    .andExpect(header().string("Cache-Control", "no-cache"))
                    .andExpect(header().doesNotExist("Last-Modified"));
        }
    }
}
