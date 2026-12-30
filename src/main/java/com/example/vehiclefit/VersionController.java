package com.example.vehiclefit;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RestController;

import java.util.Map;

@RestController
public class VersionController {

    private final String version;

    public VersionController(@Value("${RENDER_GIT_COMMIT:}") String commitHash) {
        String cleaned = commitHash == null ? "" : commitHash.strip();
        if (cleaned.isEmpty()) {
            this.version = "local";
        } else {
            this.version = cleaned.length() > 7 ? cleaned.substring(0, 7) : cleaned;
        }
    }

    @GetMapping("/api/version")
    public Map<String, String> getVersion() {
        return Map.of("version", version);
    }
}
