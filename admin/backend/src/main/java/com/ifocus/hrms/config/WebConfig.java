package com.ifocus.hrms.config;

import org.springframework.context.annotation.Configuration;
import org.springframework.web.servlet.config.annotation.CorsRegistry;
import org.springframework.web.servlet.config.annotation.ResourceHandlerRegistry;
import org.springframework.web.servlet.config.annotation.WebMvcConfigurer;
import java.nio.file.Path;

@Configuration
public class WebConfig implements WebMvcConfigurer {
  @Override
  public void addCorsMappings(CorsRegistry registry) {
    registry.addMapping("/api/**").allowedOrigins("*").allowedMethods("GET", "POST", "PUT", "DELETE");
  }

  @Override
  public void addResourceHandlers(ResourceHandlerRegistry registry) {
    Path cwd = Path.of(System.getProperty("user.dir")).toAbsolutePath();
    Path uploads = cwd.resolve("uploads");
    if (!uploads.toFile().exists() && cwd.resolve("backend").resolve("uploads").toFile().exists()) {
      uploads = cwd.resolve("backend").resolve("uploads");
    }
    registry.addResourceHandler("/uploads/**")
      .addResourceLocations(uploads.toUri().toString());
  }
}
