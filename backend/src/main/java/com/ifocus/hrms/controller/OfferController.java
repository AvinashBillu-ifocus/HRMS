package com.ifocus.hrms.controller;

import com.ifocus.hrms.dto.GenerateOfferRequest;
import com.ifocus.hrms.service.OfferLetterService;
import org.springframework.core.io.FileSystemResource;
import org.springframework.core.io.Resource;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;

import java.nio.file.Files;
import java.nio.file.Path;
import java.time.Instant;
import java.util.LinkedHashMap;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import com.fasterxml.jackson.databind.ObjectMapper;

@RestController
@RequestMapping("/api")
public class OfferController {
  private final OfferLetterService offerLetterService;

  public OfferController(OfferLetterService offerLetterService) {
    this.offerLetterService = offerLetterService;
  }

  @GetMapping("/health")
  public Map<String, Object> health() {
    return Map.of("ok", true);
  }

  @GetMapping("/offer-template")
  public ResponseEntity<Resource> template() {
    Path cwd = Path.of(System.getProperty("user.dir")).toAbsolutePath();
    Path template = cwd.resolve("templates").resolve("Offer Letter.docx");
    if (!Files.exists(template)) template = cwd.resolve("backend").resolve("templates").resolve("Offer Letter.docx");
    if (!Files.exists(template)) return ResponseEntity.notFound().build();
    return ResponseEntity.ok()
      .contentType(MediaType.parseMediaType("application/vnd.openxmlformats-officedocument.wordprocessingml.document"))
      .body(new FileSystemResource(template));
  }

  @PostMapping("/offers/generate")
  public Map<String, Object> generate(@RequestBody GenerateOfferRequest request) throws Exception {
    if (request.candidateId() == null || request.draft() == null) {
      throw new IllegalArgumentException("candidateId and draft are required.");
    }
    return offerLetterService.generate(request.candidateId(), request.draft());
  }

  @PostMapping("/offers/preview")
  public Map<String, Object> preview(@RequestBody GenerateOfferRequest request) throws Exception {
    if (request.candidateId() == null || request.draft() == null) {
      throw new IllegalArgumentException("candidateId and draft are required.");
    }
    return offerLetterService.preview(request.candidateId(), request.draft());
  }

  @GetMapping("/joining/status")
  public ResponseEntity<List<Map<String, Object>>> getJoiningStatuses() throws Exception {
    Path cwd = Path.of(System.getProperty("user.dir")).toAbsolutePath();
    Path backendDir = cwd.resolve("pom.xml").toFile().exists() ? cwd : cwd.resolve("backend");
    Path statusPath = backendDir.resolve("data").resolve("joining-status.json");
    if (!Files.exists(statusPath)) return ResponseEntity.ok(List.of());
    ObjectMapper mapper = new ObjectMapper();
    Map<String, Object>[] existing = mapper.readValue(statusPath.toFile(), Map[].class);
    return ResponseEntity.ok(List.of(existing));
  }

  @PostMapping("/joining/status")
  public Map<String, Object> updateJoiningStatus(@RequestBody Map<String, Object> request) throws Exception {
    String candidateId = String.valueOf(request.getOrDefault("candidateId", ""));
    if (candidateId.isBlank()) throw new IllegalArgumentException("candidateId is required.");
    String status = String.valueOf(request.getOrDefault("status", "")).trim();
    if (!List.of(
      "Email for Documents",
      "Awaiting Documents",
      "Map Client & PO",
      "Awaiting Joining",
      "Joined",
      "Employment Letter",
      "Master Employee"
    ).contains(status)) {
      throw new IllegalArgumentException("Invalid joining workflow status.");
    }

    Path cwd = Path.of(System.getProperty("user.dir")).toAbsolutePath();
    Path backendDir = cwd.resolve("pom.xml").toFile().exists() ? cwd : cwd.resolve("backend");
    Path dataDir = backendDir.resolve("data");
    Files.createDirectories(dataDir);
    Path statusPath = dataDir.resolve("joining-status.json");

    ObjectMapper mapper = new ObjectMapper();
    List<Map<String, Object>> records = new ArrayList<>();
    if (Files.exists(statusPath)) {
      Map<String, Object>[] existing = mapper.readValue(statusPath.toFile(), Map[].class);
      records.addAll(List.of(existing));
    }

    Map<String, Object> previous = records.stream()
      .filter(record -> candidateId.equals(record.get("candidateId")))
      .findFirst()
      .orElse(null);
    if (previous != null) {
      String previousStatus = String.valueOf(previous.getOrDefault("status", "Email for Documents"));
      boolean sameStatus = previousStatus.equals(status);
      boolean allowedNext =
        ("Email for Documents".equals(previousStatus) && "Awaiting Documents".equals(status))
        || ("Awaiting Documents".equals(previousStatus) && "Map Client & PO".equals(status))
        || ("Map Client & PO".equals(previousStatus) && "Awaiting Joining".equals(status))
        || ("Awaiting Joining".equals(previousStatus) && "Joined".equals(status))
        || ("Joined".equals(previousStatus) && "Employment Letter".equals(status))
        || ("Joined".equals(previousStatus) && "Master Employee".equals(status))
        || ("Employment Letter".equals(previousStatus) && "Master Employee".equals(status));
      if (!sameStatus && !allowedNext) {
        throw new IllegalArgumentException(
          "Invalid workflow transition from " + previousStatus + " to " + status + "."
        );
      }
    }

    Map<String, Object> record = new LinkedHashMap<>();
    record.put("candidateId", candidateId);
    record.put("status", status);
    record.put("clientName", request.getOrDefault("clientName", ""));
    record.put("poNumber", request.getOrDefault("poNumber", ""));
    record.put("updatedAt", Instant.now().toString());

    boolean replaced = false;
    for (int index = 0; index < records.size(); index++) {
      if (candidateId.equals(records.get(index).get("candidateId"))) {
        records.set(index, record);
        replaced = true;
        break;
      }
    }
    if (!replaced) records.add(record);
    mapper.writerWithDefaultPrettyPrinter().writeValue(statusPath.toFile(), records);
    return Map.of("success", true, "record", record);
  }

  @GetMapping("/offers/{candidateId}")
  public ResponseEntity<Map<String, Object>> offer(@PathVariable String candidateId) throws Exception {
    Map<String, Object> record = offerLetterService.findOffer(candidateId);
    return record == null ? ResponseEntity.notFound().build() : ResponseEntity.ok(record);
  }
}
