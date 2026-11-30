# Google S2 geographic geometry experiment

This isolated C++ smoke test builds the official
[google/s2geometry](https://github.com/google/s2geometry) library at reviewed commit
`677c8cebcff11ba11accc0b02005bc214e06e9fd`. S2 is Apache-2.0 licensed.

S2 provides spherical geographic geometry. It is suitable for validating geographic locations,
regions and distances before Roof Measure converts a small roof neighborhood into local feet. It
does not replace the planar roof-facet or 3D mesh engine.

## Run

Install CMake 3.22 or newer and a C++17 compiler, then run:

```bash
npm run s2geometry:smoke
```

On Windows PowerShell 5.1, use `npm.cmd run s2geometry:smoke`, or double-click
`Run Native Geometry Checks.cmd` at the repository root. The launcher checks for Node.js, the
.NET 8 SDK, CMake, Git, and the native build toolchain without changing PowerShell execution
policy.

The first configure downloads the pinned S2 source and its pinned Abseil dependency into the local
`.devcache` build directory. The executable checks two valid Jacksonville coordinates, computes
their spherical distance, verifies a meter-angle-meter round trip, and emits JSON.

The Node launcher handles single-configuration Linux builds and Visual Studio's multi-configuration
Windows builds. The Windows test target explicitly enables the standard math constants required by
S2 headers.

Production integration requires a native service or WebAssembly boundary. Roof-scale lengths must
continue using the repository's WGS84 local-scale rules unless a separately validated migration
shows that S2's spherical-Earth model meets the required tolerance.
