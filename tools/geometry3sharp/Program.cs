using System.Text.Json;
using g3;

var mesh = new DMesh3();
var vertices = new[]
{
    new Vector3d(0, 0, 0), new Vector3d(40, 0, 0),
    new Vector3d(40, 12, 6), new Vector3d(0, 12, 6),
    new Vector3d(40, 24, 0), new Vector3d(0, 24, 0),
};
foreach (var vertex in vertices) mesh.AppendVertex(vertex);
mesh.AppendTriangle(0, 1, 2);
mesh.AppendTriangle(0, 2, 3);
mesh.AppendTriangle(3, 2, 4);
mesh.AppendTriangle(3, 4, 5);

var valid = mesh.CheckValidity(false, FailMode.ReturnOnly);
var measurements = MeshMeasurements.VolumeArea(mesh, mesh.TriangleIndices(), mesh.GetVertex);
var expectedPlanArea = 40.0 * 24.0;
var expectedSurfaceArea = 2.0 * 40.0 * Math.Sqrt(12.0 * 12.0 + 6.0 * 6.0);
if (!valid || Math.Abs(measurements.y - expectedSurfaceArea) > 1e-8)
{
    Console.Error.WriteLine($"geometry3Sharp roof smoke test failed: valid={valid}, area={measurements.y:R}, expected={expectedSurfaceArea:R}");
    return 1;
}

Console.WriteLine(JsonSerializer.Serialize(new
{
    library = "geometry3Sharp", meshValid = valid, vertices = mesh.VertexCount,
    triangles = mesh.TriangleCount, planAreaFt2 = expectedPlanArea,
    surfaceAreaFt2 = measurements.y, expectedSurfaceAreaFt2 = expectedSurfaceArea,
    pitch = "6/12",
}));
return 0;
