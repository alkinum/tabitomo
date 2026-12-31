Pod::Spec.new do |s|
  s.name = 'TabitomoTravel'
  s.version = '1.0.0'
  s.summary = 'Travel services for tabitomo'
  s.description = 'Apple MapKit, location, private trips and on-device text inference.'
  s.license = 'Apache-2.0'
  s.author = 'tabitomo'
  s.homepage = 'https://github.com/alkinum/tabitomo'
  s.platforms = { :ios => '16.4' }
  s.source = { :path => '.' }
  s.static_framework = true
  s.dependency 'ExpoModulesCore'
  s.frameworks = 'MapKit', 'CoreLocation'
  s.weak_frameworks = 'FoundationModels'
  s.pod_target_xcconfig = { 'DEFINES_MODULE' => 'YES', 'SWIFT_COMPILATION_MODE' => 'wholemodule' }
  s.source_files = '**/*.{h,m,swift}'
end
