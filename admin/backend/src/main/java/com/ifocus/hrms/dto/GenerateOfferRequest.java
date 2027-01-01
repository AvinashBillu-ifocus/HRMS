package com.ifocus.hrms.dto;

import java.util.Map;

public record GenerateOfferRequest(String candidateId, Map<String, Object> draft) {}
