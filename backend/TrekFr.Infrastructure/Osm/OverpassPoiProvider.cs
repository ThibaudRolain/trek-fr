using System;
using System.Collections.Generic;
using System.Globalization;
using System.Linq;
using System.Net.Http;
using System.Text.Json;
using System.Threading;
using System.Threading.Tasks;
using Microsoft.Extensions.Options;
using TrekFr.Core.Abstractions;
using TrekFr.Core.Domain;

namespace TrekFr.Infrastructure.Osm;

/// <summary>
/// Récupère les POI OSM via l'API Overpass (around polyline simplifiée).
/// Catégories : Cultural (historic/tourism), Natural (natural=peak), Viewpoint,
/// Shelter (amenity=shelter). Les éléments sans nom sont ignorés.
/// </summary>
public sealed class OverpassPoiProvider(
    HttpClient http,
    IOptions<OverpassOptions> options) : IPoiProvider
{
    private readonly OverpassOptions _options = options.Value;

    public async Task<IReadOnlyList<Poi>> FindNearAsync(
        IReadOnlyList<Coordinate> trackPoints,
        double bufferMeters,
        PoiCategory categories,
        CancellationToken ct = default)
    {
        if (trackPoints.Count == 0) return Array.Empty<Poi>();

        var bbox = ComputeBbox(trackPoints, bufferMeters);
        var query = BuildQuery(bbox, _options.QueryTimeoutSeconds);

        using var content = new FormUrlEncodedContent(
            new[] { KeyValuePair.Create("data", query) });
        HttpResponseMessage resp;
        try
        {
            resp = await http.PostAsync("/api/interpreter", content, ct);
        }
        catch (Exception ex) when (ex is not OperationCanceledException)
        {
            throw new OverpassException($"Overpass HTTP request failed: {ex.Message}", ex);
        }

        if (!resp.IsSuccessStatusCode)
        {
            var body = await resp.Content.ReadAsStringAsync(ct);
            throw new OverpassException(
                $"Overpass returned {(int)resp.StatusCode}: {body[..Math.Min(body.Length, 200)]}");
        }

        await using var stream = await resp.Content.ReadAsStreamAsync(ct);
        List<Poi> pois;
        try
        {
            pois = ParseResponse(stream, trackPoints[0]);
        }
        catch (JsonException ex)
        {
            throw new OverpassException($"Failed to parse Overpass response: {ex.Message}", ex);
        }

        return pois
            .OrderBy(p => PolylineSimplifier.Haversine(trackPoints[0], p.Location))
            .Take(_options.MaxResults)
            .ToList();
    }

    // ----- query builder -----

    internal static string ComputeBbox(IReadOnlyList<Coordinate> points, double bufferMeters)
    {
        var minLat = double.PositiveInfinity;
        var maxLat = double.NegativeInfinity;
        var minLon = double.PositiveInfinity;
        var maxLon = double.NegativeInfinity;
        foreach (var p in points)
        {
            if (p.Latitude < minLat) minLat = p.Latitude;
            if (p.Latitude > maxLat) maxLat = p.Latitude;
            if (p.Longitude < minLon) minLon = p.Longitude;
            if (p.Longitude > maxLon) maxLon = p.Longitude;
        }
        var latDelta = bufferMeters / 111_000.0;
        var midLat = (minLat + maxLat) / 2.0;
        var lonDelta = bufferMeters / (111_000.0 * Math.Cos(midLat * Math.PI / 180.0));
        return string.Create(CultureInfo.InvariantCulture,
            $"{minLat - latDelta:0.######},{minLon - lonDelta:0.######},{maxLat + latDelta:0.######},{maxLon + lonDelta:0.######}");
    }

    internal static string BuildQuery(string bbox, int timeout)
    {
        return $"""
            [out:json][timeout:{timeout}];
            (
              nwr({bbox})[historic];
              nwr({bbox})[tourism];
              nwr({bbox})[natural=peak];
              nwr({bbox})[natural=water][name];
              nwr({bbox})[natural=wood][name];
              nwr({bbox})[amenity=shelter];
            );
            out center tags 60;
            """;
    }

    // ----- response parser -----

    internal static List<Poi> ParseResponse(System.IO.Stream stream, Coordinate trackStart)
    {
        using var doc = JsonDocument.Parse(stream);
        var elements = doc.RootElement.GetProperty("elements");
        var result = new List<Poi>();

        foreach (var el in elements.EnumerateArray())
        {
            // Resolve lat/lon: nodes have lat/lon directly; ways/relations have center.
            double lat, lon;
            var elType = el.GetProperty("type").GetString();

            if (elType == "node")
            {
                if (!el.TryGetProperty("lat", out var latEl) || !el.TryGetProperty("lon", out var lonEl))
                    continue;
                lat = latEl.GetDouble();
                lon = lonEl.GetDouble();
            }
            else
            {
                if (!el.TryGetProperty("center", out var center)) continue;
                lat = center.GetProperty("lat").GetDouble();
                lon = center.GetProperty("lon").GetDouble();
            }

            if (!el.TryGetProperty("tags", out var tags)) continue;

            // Skip unnamed elements.
            if (!tags.TryGetProperty("name", out var nameProp)) continue;
            var name = nameProp.GetString();
            if (string.IsNullOrWhiteSpace(name)) continue;

            var id = el.GetProperty("id").GetInt64().ToString(CultureInfo.InvariantCulture);
            var osmType = elType switch { "way" => "way", "relation" => "relation", _ => "node" };

            var category = DetermineCategory(tags);
            var url = BuildUrl(tags, osmType, id);
            var description = tags.TryGetProperty("description", out var desc) ? desc.GetString() : null;
            var wikidataId = tags.TryGetProperty("wikidata", out var wd) ? wd.GetString() : null;

            result.Add(new Poi(
                Id: $"osm:{osmType}:{id}",
                Name: name,
                Location: new Coordinate(lat, lon),
                Category: category,
                Description: description,
                Url: url,
                WikidataId: wikidataId));
        }

        return result;
    }

    private static PoiCategory DetermineCategory(JsonElement tags)
    {
        if (tags.TryGetProperty("tourism", out var tourism) && tourism.GetString() == "viewpoint")
            return PoiCategory.Viewpoint;
        if (tags.TryGetProperty("amenity", out var amenity) && amenity.GetString() == "shelter")
            return PoiCategory.Shelter;
        if (tags.TryGetProperty("natural", out _))
            return PoiCategory.Natural;
        return PoiCategory.Cultural;
    }

    private static string BuildUrl(JsonElement tags, string osmType, string id)
    {
        if (tags.TryGetProperty("wikipedia", out var wiki))
        {
            var wikiVal = wiki.GetString();
            if (!string.IsNullOrEmpty(wikiVal))
            {
                // Format: "fr:Titre" → "https://fr.wikipedia.org/wiki/Titre"
                var colon = wikiVal.IndexOf(':');
                if (colon > 0)
                {
                    var lang = wikiVal[..colon];
                    var title = wikiVal[(colon + 1)..];
                    return $"https://{lang}.wikipedia.org/wiki/{Uri.EscapeDataString(title)}";
                }
            }
        }
        return $"https://www.openstreetmap.org/{osmType}/{id}";
    }
}
