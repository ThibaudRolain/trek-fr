namespace TrekFr.Infrastructure.Osm;

public sealed class OverpassOptions
{
    public const string SectionName = "Overpass";

    public string BaseUrl { get; init; } = "https://overpass-api.de";
    public double BufferMeters { get; init; } = 3000;
    public int MaxResults { get; init; } = 60;
    public int QueryTimeoutSeconds { get; init; } = 10;
}
