# geometry3Sharp roof geometry experiment

This isolated .NET 8 console project proves that
[geometry3Sharp](https://github.com/gradientspace/geometry3Sharp) can build and validate a roof
mesh alongside Roof Measure. It does not replace the browser tracer or silently alter customer
measurements.

The dependency is pinned to NuGet package `geometry3Sharp` version `1.0.324`. The package and
upstream repository use the Boost Software License 1.0.

## Run

Install the .NET 8 SDK, then from the repository root run:

```bash
npm run geometry3sharp:smoke
```

On Windows PowerShell 5.1, use `npm.cmd run geometry3sharp:smoke` so the command does not depend
on PowerShell script execution policy. You can also double-click `Run Native Geometry Checks.cmd`
at the repository root to run both native-library checks.

The command creates a two-plane, 40 ft by 24 ft gable at 6/12 pitch, validates its `DMesh3`
topology, and independently checks the triangle surface area against the analytic roof area. It
prints a JSON result and exits nonzero if topology or area validation fails.

## Integration boundary

Roof Measure runs in JavaScript in a browser. geometry3Sharp is C# and cannot be called directly
by the static web application. Production use requires a server-side .NET worker or WebAssembly
boundary, versioned JSON schemas, deterministic unit conversion, and parity tests against
`roofmodel.js`.

Before using it on customer roofs, add fixtures for disconnected components, shared-edge
agreement, non-manifold junctions, holes, missing planes, and mixed roof levels. The library must
act as an independent validator; it must not repair uncertain geometry without retaining the raw
trace and recording the change.
