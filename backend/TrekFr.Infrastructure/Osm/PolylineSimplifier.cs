using System;
using System.Collections.Generic;
using TrekFr.Core.Domain;

namespace TrekFr.Infrastructure.Osm;

/// <summary>
/// Reduces a track polyline to at most <see cref="MaxVertices"/> points using a
/// minimum-spacing filter (every point more than <see cref="MinSpacingMeters"/> from
/// the previous kept point is retained). First and last points are always preserved.
/// </summary>
internal static class PolylineSimplifier
{
    internal const int MaxVertices = 300;
    internal const double MinSpacingMeters = 250d;
    private const double EarthRadiusMeters = 6_371_000d;

    public static IReadOnlyList<Coordinate> Simplify(IReadOnlyList<Coordinate> points)
    {
        if (points.Count <= 2) return points;

        var result = new List<Coordinate>(Math.Min(points.Count, MaxVertices)) { points[0] };
        var last = points[0];

        for (var i = 1; i < points.Count - 1; i++)
        {
            if (Haversine(last, points[i]) >= MinSpacingMeters)
            {
                result.Add(points[i]);
                last = points[i];
                if (result.Count >= MaxVertices - 1) break;
            }
        }

        result.Add(points[points.Count - 1]);
        return result;
    }

    internal static double Haversine(Coordinate a, Coordinate b)
    {
        var lat1 = ToRad(a.Latitude);
        var lat2 = ToRad(b.Latitude);
        var dLat = ToRad(b.Latitude - a.Latitude);
        var dLon = ToRad(b.Longitude - a.Longitude);
        var sinLat = Math.Sin(dLat / 2);
        var sinLon = Math.Sin(dLon / 2);
        var h = sinLat * sinLat + Math.Cos(lat1) * Math.Cos(lat2) * sinLon * sinLon;
        return 2 * EarthRadiusMeters * Math.Asin(Math.Min(1, Math.Sqrt(h)));
    }

    private static double ToRad(double deg) => deg * Math.PI / 180d;
}
