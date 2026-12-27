#pragma warning disable CS1591

using System;
using System.Globalization;
using System.Net.Http;
using System.Net.Http.Json;
using System.Text.Json;
using System.Text.RegularExpressions;
using System.Threading;
using System.Threading.Tasks;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace WebApi.Controllers;

[Authorize(Policy = "NormalUser")]
[ApiController]
[Route("[controller]")]
public class AiCostSummaryController : ControllerBase
{
    // Only the local Ollama server is used.
    private const string Model = "qwen2.5:1.5b";
    private static readonly HttpClient Ollama = new()
    {
        BaseAddress = new Uri("http://127.0.0.1:11434/"),
        Timeout = TimeSpan.FromSeconds(120)
    };

    public record SummaryInput(
        decimal Total,
        int Count,
        string HighestCategory,
        decimal HighestCategoryAmount,
        decimal CurrentMonthAmount,
        decimal PreviousMonthAmount
    );

    private sealed record OllamaResponse(string? Response);

    [HttpPost]
    public async Task<IActionResult> Generate(
        [FromBody] SummaryInput input,
        CancellationToken cancellationToken
    )
    {
        if (input.Count <= 0 ||
            input.Total <= 0 ||
            input.Total > 1000000000m ||
            input.HighestCategoryAmount <= 0 ||
            input.HighestCategoryAmount > input.Total ||
            input.CurrentMonthAmount < 0 ||
            input.PreviousMonthAmount < 0 ||
            input.CurrentMonthAmount > input.Total ||
            input.PreviousMonthAmount > input.Total ||
            input.CurrentMonthAmount + input.PreviousMonthAmount > input.Total ||
            string.IsNullOrWhiteSpace(input.HighestCategory) ||
            input.HighestCategory.Length > 80)
        {
            return BadRequest(new
            {
                message = "Valid recorded expense totals are required."
            });
        }

        // Calculate the comparison in C#, not in the language model.
        var difference = input.CurrentMonthAmount - input.PreviousMonthAmount;
        decimal? changePercent = input.PreviousMonthAmount > 0
            ? Math.Round(difference / input.PreviousMonthAmount * 100, 1)
            : null;

        var direction = difference > 0 ? "increased"
            : difference < 0 ? "decreased"
            : "remained unchanged";

        string Money(decimal amount) =>
            amount.ToString("0.00", CultureInfo.InvariantCulture) + " EUR";

        var percentText = changePercent.HasValue
            ? " (" + Math.Abs(changePercent.Value)
                .ToString("0.0", CultureInfo.InvariantCulture) + "%)"
            : "";

        var comparison = difference == 0
            ? "Overall recorded costs remained unchanged."
            : $"Overall recorded costs {direction} by " +
              Money(Math.Abs(difference)) + percentText + ".";

        if (!changePercent.HasValue)
        {
            comparison += " A percentage comparison is unavailable because " +
                          "no expenses were recorded in the previous comparison period.";
        }

        // All displayed figures and attributions are calculated by C#.
        var calculatedFacts =
            $"Total recorded costs over the last six calendar months: {Money(input.Total)} " +
            $"across {input.Count} expenses. " +
            $"The highest-cost category is {input.HighestCategory.Trim()} " +
            $"at {Money(input.HighestCategoryAmount)}. " +
            $"For the equivalent month-to-date periods, overall costs are " +
            $"{Money(input.CurrentMonthAmount)} versus " +
            $"{Money(input.PreviousMonthAmount)} last month. " +
            comparison;

        // Ollama receives only the qualitative overall trend. It cannot
        // confuse the overall change with a specific expense category.
        var trendFact =
            $"Overall recorded vehicle costs {direction} compared with " +
            "the equivalent elapsed days of the previous month.";

        var prompt =
            "Paraphrase the provided fact in one short, clear English sentence. " +
            "Keep the exact meaning. Describe overall recorded vehicle costs only. " +
            "Do not add numbers, monetary values, percentages, expense categories, " +
            "causes, predictions or advice. Output only the sentence.\nFact: " + trendFact;

        try
        {
            using var response = await Ollama.PostAsJsonAsync(
                "api/generate",
                new
                {
                    model = Model,
                    prompt,
                    stream = false,
                    options = new
                    {
                        temperature = 0.1,
                        num_predict = 64
                    }
                },
                cancellationToken
            );

            if (!response.IsSuccessStatusCode)
            {
                return StatusCode(502, new
                {
                    message = "Ollama could not generate a cost summary."
                });
            }

            var result = await response.Content
                .ReadFromJsonAsync<OllamaResponse>(
                    cancellationToken: cancellationToken
                );

            if (string.IsNullOrWhiteSpace(result?.Response))
            {
                return StatusCode(502, new
                {
                    message = "Ollama returned an empty summary."
                });
            }

            var observation = result.Response.Trim();

            // Do not display a generated observation that introduces figures.
            if (observation.Length > 300 ||
                Regex.IsMatch(observation, @"[\d%€$]") ||
                Regex.IsMatch(observation, @"\b(EUR|USD|fuel|parking|maintenance)\b",
                    RegexOptions.IgnoreCase))
            {
                return StatusCode(502, new
                {
                    message = "The generated observation did not match the requested format."
                });
            }

            return Ok(new
            {
                summary = "Calculated facts: " + calculatedFacts +
                    "\n\nAI observation: " + observation
            });
        }
        catch (OperationCanceledException)
            when (!cancellationToken.IsCancellationRequested)
        {
            return StatusCode(504, new
            {
                message = "The local AI model took too long to respond."
            });
        }
        catch (HttpRequestException)
        {
            return StatusCode(503, new
            {
                message = "Ollama is unavailable. Please start Ollama."
            });
        }
        catch (JsonException)
        {
            return StatusCode(502, new
            {
                message = "Ollama returned an invalid response."
            });
        }
    }
}
