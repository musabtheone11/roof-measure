#include <cmath>
#include <iomanip>
#include <iostream>

#include "s2/s2earth.h"
#include "s2/s2latlng.h"

int main() {
  const S2LatLng west = S2LatLng::FromDegrees(30.1450, -81.6500);
  const S2LatLng east = S2LatLng::FromDegrees(30.1450, -81.6490);
  if (!west.is_valid() || !east.is_valid()) return 1;

  const double meters = S2Earth::GetDistanceMeters(west, east);
  const double round_trip = S2Earth::ToMeters(S2Earth::MetersToAngle(meters));
  if (meters < 90.0 || meters > 105.0 || std::abs(round_trip - meters) > 1e-9) {
    std::cerr << "S2 geographic smoke test failed: " << meters << " meters\n";
    return 1;
  }

  std::cout << std::fixed << std::setprecision(6)
            << "{\"library\":\"google/s2geometry\",\"valid\":true,"
            << "\"distanceMeters\":" << meters
            << ",\"roundTripMeters\":" << round_trip << "}\n";
  return 0;
}
