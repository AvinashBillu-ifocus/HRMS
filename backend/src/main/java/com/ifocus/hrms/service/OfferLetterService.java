package com.ifocus.hrms.service;

import com.fasterxml.jackson.databind.ObjectMapper;
import org.apache.poi.openxml4j.opc.OPCPackage;
import org.apache.poi.xwpf.usermodel.*;
import org.springframework.stereotype.Service;

import java.io.*;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.time.Instant;
import java.time.LocalDate;
import java.time.format.DateTimeFormatter;
import java.util.*;

@Service
public class OfferLetterService {
  private final ObjectMapper mapper = new ObjectMapper();

  private Path backendDir() {
    Path cwd = Path.of(System.getProperty("user.dir")).toAbsolutePath();
    if (cwd.resolve("pom.xml").toFile().exists()) return cwd;
    return cwd.resolve("backend");
  }

  private Path templatePath() {
    return backendDir().resolve("templates").resolve("Offer Letter.docx");
  }

  private Path uploadsDir() throws IOException {
    Path dir = backendDir().resolve("uploads");
    Files.createDirectories(dir);
    return dir;
  }

  private String text(Map<String, Object> map, String key) {
    Object value = map.get(key);
    return value == null ? "" : String.valueOf(value);
  }

  @SuppressWarnings("unchecked")
  private Map<String, Object> nested(Map<String, Object> map, String key) {
    Object value = map.get(key);
    return value instanceof Map ? (Map<String, Object>) value : Collections.emptyMap();
  }

  private String formatDate(String isoDate) {
    if (isoDate == null || isoDate.isBlank()) return "";
    try {
      return LocalDate.parse(isoDate).format(DateTimeFormatter.ofPattern("d MMMM yyyy", Locale.ENGLISH));
    } catch (Exception exception) {
      return isoDate;
    }
  }

  private String inr(Object value) {
    long number;
    if (value instanceof Number) number = ((Number) value).longValue();
    else {
      try {
        number = Math.round(Double.parseDouble(String.valueOf(value).replace(",", "")));
      } catch (Exception exception) {
        number = 0;
      }
    }
    String raw = String.format(Locale.ENGLISH, "%d", number);
    if (raw.length() <= 3) return raw;
    String lastThree = raw.substring(raw.length() - 3);
    String prefix = raw.substring(0, raw.length() - 3);
    StringBuilder grouped = new StringBuilder(prefix);
    if (grouped.length() > 2) {
      String prefixValue = grouped.toString();
      grouped = new StringBuilder();
      while (prefixValue.length() > 2) {
        grouped.insert(0, "," + prefixValue.substring(prefixValue.length() - 2));
        prefixValue = prefixValue.substring(0, prefixValue.length() - 2);
      }
      grouped.insert(0, prefixValue);
    }
    return grouped + "," + lastThree;
  }

  private long number(Map<String, Object> draft, String key) {
    try {
      return Math.round(Double.parseDouble(text(draft, key).replace(",", "")));
    } catch (Exception exception) {
      return 0;
    }
  }

  private void replaceInParagraph(XWPFParagraph paragraph, Map<String, String> replacements) {
    List<XWPFRun> runs = paragraph.getRuns();
    if (runs.isEmpty()) return;
    boolean runLevelChanged = false;
    for (XWPFRun run : runs) {
      String runText = run.text();
      if (runText == null) continue;
      String updatedRunText = runText;
      for (Map.Entry<String, String> entry : replacements.entrySet()) {
        if (entry.getKey() != null && !entry.getKey().isEmpty()
          && !entry.getKey().contains("HeaderValue")) {
          updatedRunText = updatedRunText.replace(entry.getKey(), entry.getValue());
        }
      }
      if (!runText.equals(updatedRunText)) {
        run.setText(updatedRunText, 0);
        runLevelChanged = true;
      }
    }
    if (runLevelChanged) return;

    String original = paragraph.getText();
    String updated = original;
    for (Map.Entry<String, String> entry : replacements.entrySet()) {
      if (entry.getKey() != null && !entry.getKey().isEmpty()
        && !entry.getKey().contains("HeaderValue")) {
        updated = updated.replace(entry.getKey(), entry.getValue());
      }
    }
    if (original.equals(updated)) return;

    runs.get(0).setText(updated, 0);
    for (int index = 1; index < runs.size(); index++) {
      runs.get(index).setText("", 0);
    }
  }

  private void replaceInTable(XWPFTable table, Map<String, String> replacements) {
    for (XWPFTableRow row : table.getRows()) {
      for (XWPFTableCell cell : row.getTableCells()) {
        for (XWPFParagraph paragraph : cell.getParagraphs()) {
          replaceInParagraph(paragraph, replacements);
        }
        for (XWPFTable nested : cell.getTables()) {
          replaceInTable(nested, replacements);
        }
      }
    }
  }

  private void replaceInDocument(XWPFDocument document, Map<String, String> replacements) {
    for (XWPFParagraph paragraph : document.getParagraphs()) {
      replaceInParagraph(paragraph, replacements);
    }
    for (XWPFTable table : document.getTables()) {
      replaceInTable(table, replacements);
    }
  }

  private void replaceInHeaderFooter(XWPFHeaderFooter headerFooter, Map<String, String> replacements) {
    if (headerFooter == null) return;
    for (XWPFParagraph paragraph : headerFooter.getParagraphs()) {
      replaceInParagraph(paragraph, replacements);
    }
    for (XWPFTable table : headerFooter.getTables()) {
      replaceInTable(table, replacements);
    }
  }

  private Map<String, String> replacements(Map<String, Object> draft) {
    Map<String, Object> company = nested(draft, "company");
    Map<String, Object> employmentTerms = nested(draft, "employmentTerms");
    long basic = number(draft, "basic");
    long hra = number(draft, "hra");
    long specialAllowance = number(draft, "specialAllowance");
    long bonus = number(draft, "bonus");
    long pf = number(draft, "pf");
    long esi = number(draft, "esi");
    long gratuity = number(draft, "gratuity");
    long mediclaim = number(draft, "mediclaim");
    long monthlyGross = basic + hra + specialAllowance + bonus;
    long monthlyContribution = pf + esi + gratuity + mediclaim;
    long monthlyCtc = monthlyGross + monthlyContribution;
    long annualCtc = monthlyCtc * 12;
    long annualGross = monthlyGross * 12;
    String addressLine2 = text(draft, "addressLine2");
    String landmark = text(draft, "landmark");
    String district = text(draft, "district");
    String address = String.join(", ", Arrays.stream(new String[]{
      addressLine2, landmark,
      text(draft, "city") + (district.isBlank() ? "" : ", " + district) +
        ", " + text(draft, "state") + " - " + text(draft, "pinCode")
    }).filter(value -> value != null && !value.isBlank()).toArray(String[]::new));

    Map<String, String> replacements = new LinkedHashMap<>();
    String expectedJoiningDate = text(employmentTerms, "commencementDate");
    if (expectedJoiningDate.isBlank()) expectedJoiningDate = text(draft, "joiningDate");
    replacements.put("${dateofjoining_separate}", formatDate(expectedJoiningDate));
    replacements.put("Ms. xxxx", text(draft, "salutation") + " " + text(draft, "candidateName"));
    replacements.put("Ponnuru Leela Venkata Sai Kumar", text(draft, "parentName"));
    replacements.put("10-15-52B/1, santhi nagar", text(draft, "addressLine1"));
    replacements.put("near jayausha tm school, Kavali, Kavali, Kavali, Nellore, Andhra Pradesh - 524201", address);
    replacements.put("Ponnuru Jyothismaye", text(draft, "candidateName"));
    replacements.put("SAP BODS Senior Software Engineer", text(draft, "designation"));
    replacements.put("12,00,000", inr(annualCtc));
    replacements.put("Twelve Lakh Rupees Only", text(draft, "annualCtcWords"));
    replacements.put("iFocus / HR / OFFLET / 11– 26 /19",
      "iFocus / HR / OFFLET / " + text(draft, "offerReference"));
    replacements.put("11th November 2026", formatDate(text(draft, "offerDate")));
    replacements.put("Agamya Ruben", text(company, "signatoryName"));
    replacements.put("HR  Lead", text(company, "signatoryDesignation"));
    replacements.put("5,59,848", inr(basic * 12));
    replacements.put("2,79,924", inr(hra * 12));
    replacements.put("2,79,912", inr(bonus * 12));
    replacements.put("11,19,684", inr(annualGross));
    replacements.put("46,654", inr(basic));
    replacements.put("23,327", inr(hra));
    replacements.put("23,326", inr(specialAllowance));
    replacements.put("93,307", inr(monthlyGross));
    replacements.put("3,250", inr(pf));
    replacements.put("2,243", inr(gratuity));
    replacements.put("1,200", inr(mediclaim));
    replacements.put("6,693", inr(monthlyContribution));
    replacements.put("1,00,000", inr(monthlyCtc));
    replacements.put("UDN Altius #13, 15th Cross 3rd Floor Above Federal Bank 100 ft Road, JP Nagar 6th Phase Bangalore - 560 078",
      text(company, "address") + ", " + text(company, "city") + " - " + text(company, "pinCode"));
    replacements.put("080-40997109", text(company, "telephone"));
    replacements.put("U72900KA2007PTC042022", text(company, "cin"));
    Object documentEditsValue = draft.get("documentEdits");
    if (documentEditsValue instanceof Map<?, ?> documentEdits) {
      documentEdits.forEach((from, to) -> {
        String fromText = String.valueOf(from);
        String toText = String.valueOf(to);
        if (!fromText.contains("HeaderValue") && !toText.contains("HeaderValue")
          && !fromText.isBlank() && !toText.isBlank()) {
          replacements.put(fromText, toText);
        }
      });
    }
    return replacements;
  }

  public Map<String, Object> generate(String candidateId, Map<String, Object> draft) throws Exception {
    return generate(candidateId, draft, true);
  }

  public Map<String, Object> preview(String candidateId, Map<String, Object> draft) throws Exception {
    return generate(candidateId, draft, false);
  }

  private Map<String, Object> generate(String candidateId, Map<String, Object> draft, boolean persist) throws Exception {
    Map<String, String> replacements = replacements(draft);
    Path uploads = uploadsDir();
    String safeId = candidateId.replaceAll("[^a-zA-Z0-9_-]", "_");
    Path docxPath = uploads.resolve(safeId + ".docx");
    Path pdfPath = uploads.resolve(safeId + ".pdf");

    try (InputStream input = Files.newInputStream(templatePath());
         OPCPackage packageToClose = OPCPackage.open(input);
         XWPFDocument document = new XWPFDocument(packageToClose)) {
      replaceInDocument(document, replacements);
      for (XWPFHeader header : document.getHeaderList()) {
        replaceInHeaderFooter(header, replacements);
      }
      for (XWPFFooter footer : document.getFooterList()) {
        replaceInHeaderFooter(footer, replacements);
      }
      try (OutputStream output = Files.newOutputStream(docxPath)) {
        document.write(output);
      }
    }

    convertWithLibreOffice(docxPath, uploads);
    if (!Files.exists(pdfPath)) {
      throw new IllegalStateException("LibreOffice did not generate the four-page PDF.");
    }

    byte[] pdf = Files.readAllBytes(pdfPath);
    String pdfText = new String(pdf, StandardCharsets.ISO_8859_1);
    if (!pdfText.contains("/Count 4")) {
      throw new IllegalStateException("Generated PDF must contain exactly four pages.");
    }

    Map<String, Object> record = new LinkedHashMap<>();
    record.put("candidateId", candidateId);
    record.put("offerReference", text(draft, "offerReference"));
    record.put("docxFile", docxPath.getFileName().toString());
    record.put("pdfFile", pdfPath.getFileName().toString());
    record.put("draft", draft);
    record.put("createdAt", Instant.now().toString());
    record.put("updatedAt", Instant.now().toString());
    record.put("version", 1);

    if (persist) {
    Path dataDir = backendDir().resolve("data");
    Files.createDirectories(dataDir);
    Path offersPath = dataDir.resolve("offers.json");
    List<Map<String, Object>> offers = new ArrayList<>();
    if (Files.exists(offersPath)) {
      Map<String, Object>[] existing = mapper.readValue(offersPath.toFile(), Map[].class);
      offers.addAll(Arrays.asList(existing));
    }

    String now = Instant.now().toString();
    record.put("createdAt", now);
    record.put("updatedAt", now);

    int existingIndex = -1;
    for (int index = 0; index < offers.size(); index++) {
      if (candidateId.equals(offers.get(index).get("candidateId"))) {
        existingIndex = index;
        record.put("createdAt", offers.get(index).get("createdAt"));
        record.put("version", ((Number) offers.get(index).getOrDefault("version", 1)).intValue() + 1);
      }
    }
    if (existingIndex >= 0) offers.set(existingIndex, record);
    else offers.add(record);
    mapper.writerWithDefaultPrettyPrinter().writeValue(offersPath.toFile(), offers);
    }

    Map<String, Object> result = new LinkedHashMap<>();
    result.put("success", true);
    result.put("pdfUrl", "/uploads/" + pdfPath.getFileName());
    result.put("docxUrl", "/uploads/" + docxPath.getFileName());
    result.put("record", record);
    return result;
  }

  private void convertWithLibreOffice(Path docxPath, Path outputDir) throws IOException, InterruptedException {
    List<String> commands = List.of(
      "soffice",
      "libreoffice",
      "C:\\Program Files\\LibreOffice\\program\\soffice.com"
    );
    IOException lastError = null;
    for (String command : commands) {
      ProcessBuilder processBuilder = new ProcessBuilder(
        command, "--headless", "--convert-to", "pdf", "--outdir",
        outputDir.toString(), docxPath.toString()
      );
      processBuilder.redirectErrorStream(true);
      try {
        Process process = processBuilder.start();
        process.getInputStream().transferTo(OutputStream.nullOutputStream());
        int exitCode = process.waitFor();
        if (exitCode == 0) return;
      } catch (IOException exception) {
        lastError = exception;
      }
    }
    throw lastError != null
      ? lastError
      : new IOException("LibreOffice is required to generate the PDF.");
  }

  public Map<String, Object> findOffer(String candidateId) throws IOException {
    Path offersPath = backendDir().resolve("data").resolve("offers.json");
    if (!Files.exists(offersPath)) return null;
    Map<String, Object>[] offers = mapper.readValue(offersPath.toFile(), Map[].class);
    for (Map<String, Object> offer : offers) {
      if (candidateId.equals(offer.get("candidateId"))) return offer;
    }
    return null;
  }
}
