using System;
using System.Net.Http;
using System.Text.Json;
using System.Threading;
using System.Threading.Tasks;

namespace TrekFr.Infrastructure.Booking;

public sealed class GitesDeFranceService(HttpClient http)
{
    private const string SuggestEndpoint =
        "https://www.gites-de-france.com/fr/g2f_autocomplete?q={0}";

    public async Task<string> ResolveSearchUrlAsync(string communeName, CancellationToken ct = default)
    {
        try
        {
            var endpoint = string.Format(SuggestEndpoint, Uri.EscapeDataString(communeName));
            using var response = await http.GetAsync(endpoint, ct);
            if (!response.IsSuccessStatusCode) return FallbackUrl(communeName);

            var json = await response.Content.ReadAsStringAsync(ct);
            using var doc = JsonDocument.Parse(json);

            // Structure: { results: { towns: { results: [ { entity_id: "37044", entity_type: "towns" }, ... ] } } }
            if (!doc.RootElement.TryGetProperty("results", out var results)) return FallbackUrl(communeName);
            if (!results.TryGetProperty("towns", out var towns)) return FallbackUrl(communeName);
            if (!towns.TryGetProperty("results", out var items)) return FallbackUrl(communeName);

            foreach (var item in items.EnumerateArray())
            {
                if (!item.TryGetProperty("entity_type", out var type) || type.GetString() != "towns") continue;
                if (!item.TryGetProperty("entity_id", out var idProp)) continue;
                var id = idProp.GetString();
                if (!string.IsNullOrEmpty(id))
                    return $"https://www.gites-de-france.com/fr/search?towns={id}";
            }

            return FallbackUrl(communeName);
        }
        catch
        {
            return FallbackUrl(communeName);
        }
    }

    private static string FallbackUrl(string name) =>
        $"https://www.google.fr/search?q={Uri.EscapeDataString("gîtes de france " + name)}";
}
