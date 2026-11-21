# frozen_string_literal: true

require_relative "lib/internetadventurer"

Gem::Specification.new do |s|
  s.name = "internetadventurer"
  s.version = InternetAdventurer::VERSION
  s.summary = "The Internet Adventurer API client for Ruby"
  s.homepage = "https://internetadventurer.com/platform/documentation"
  s.license = "MIT"
  s.authors = ["Internet Adventurer"]
  s.files = ["lib/internetadventurer.rb", "README.md", "LICENSE"]
  s.required_ruby_version = ">= 3.1"
  s.metadata = { "documentation_uri" => "https://internetadventurer.com/platform/documentation/reference", "rubygems_mfa_required" => "true" }
end
