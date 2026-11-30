cmake_minimum_required(VERSION 3.22)
project(roof-s2-smoke LANGUAGES CXX)

include(FetchContent)
set(BUILD_TESTS OFF CACHE BOOL "" FORCE)
set(BUILD_EXAMPLES OFF CACHE BOOL "" FORCE)
set(BUILD_SHARED_LIBS OFF CACHE BOOL "" FORCE)
set(FETCH_ABSEIL ON CACHE BOOL "" FORCE)
set(CMAKE_POSITION_INDEPENDENT_CODE ON CACHE BOOL "" FORCE)

FetchContent_Declare(
  s2geometry
  GIT_REPOSITORY https://github.com/google/s2geometry.git
  GIT_TAG 677c8cebcff11ba11accc0b02005bc214e06e9fd
  GIT_SHALLOW TRUE
)
FetchContent_MakeAvailable(s2geometry)

add_executable(roof-s2-smoke main.cc)
target_compile_features(roof-s2-smoke PRIVATE cxx_std_17)
if(MSVC)
  target_compile_definitions(roof-s2-smoke PRIVATE _USE_MATH_DEFINES NOMINMAX)
endif()
target_link_libraries(roof-s2-smoke PRIVATE s2)
