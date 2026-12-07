#pragma warning disable CS1591

using System;
using System.Linq;
using System.Security.Claims;
using System.Threading.Tasks;

using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;

using Persistence;

namespace WebApi.Controllers;

[Authorize(Policy = "NormalUser")]
[ApiController]
[Route("[controller]")]
public class ProfileController : ControllerBase
{
    private readonly ApplicationDbContext _db;

    public ProfileController(ApplicationDbContext db)
    {
        _db = db;
    }

    // =========================================
    // DTOs
    // =========================================

    public record ProfileDto(
        int Id,
        string FirstName,
        string LastName,
        string Email,
        string? Phone,
        string? ProfileImage,
        DateTime CreatedAt
    );

    public record UpdateProfileDto(
        string FirstName,
        string LastName,
        string? Phone,
        string? ProfileImage
    );

    // =========================================
    // KEYCLOAK USER
    // =========================================

    private string? GetKeycloakId()
    {
        return User.FindFirst("sub")?.Value
            ?? User.FindFirst(ClaimTypes.NameIdentifier)?.Value;
    }

    private async Task<Core.Entities.User?> FindCurrentUserAsync()
    {
        var keycloakId = GetKeycloakId();

        if (string.IsNullOrWhiteSpace(keycloakId))
        {
            return null;
        }

        var username = $"keycloak:{keycloakId}";

        return await _db.Set<Core.Entities.User>()
            .FirstOrDefaultAsync(u => u.Username == username);
    }

    // =========================================
    // ENTITY -> DTO
    // =========================================

    private static ProfileDto ToDto(Core.Entities.User user)
    {
        return new ProfileDto(
            user.Id,
            user.FirstName,
            user.LastName,
            user.Email,
            user.Phone,
            user.ProfileImage,
            user.CreatedAt
        );
    }

    // =========================================
    // GET /Profile
    // =========================================

    [HttpGet]
    public async Task<ActionResult<ProfileDto>> GetProfile()
    {
        var keycloakId = GetKeycloakId();

        if (string.IsNullOrWhiteSpace(keycloakId))
        {
            return Unauthorized();
        }

        var currentUser = await FindCurrentUserAsync();

        // Create local account if it does not exist yet.
        if (currentUser is null)
        {
            var email =
                User.FindFirst("email")?.Value
                ?? User.FindFirst(ClaimTypes.Email)?.Value;

            if (string.IsNullOrWhiteSpace(email))
            {
                return BadRequest("Email is missing.");
            }

            var emailExists = await _db.Set<Core.Entities.User>()
                .AnyAsync(u => u.Email.ToLower() == email.ToLower());

            if (emailExists)
            {
                return Conflict("Email already exists.");
            }

            currentUser = new Core.Entities.User
            {
                Username = $"keycloak:{keycloakId}",

                FirstName =
                    User.FindFirst("given_name")?.Value
                    ?? User.FindFirst(ClaimTypes.GivenName)?.Value
                    ?? "User",

                LastName =
                    User.FindFirst("family_name")?.Value
                    ?? User.FindFirst(ClaimTypes.Surname)?.Value
                    ?? "Unknown",

                Email = email,
                CreatedAt = DateTime.UtcNow
            };

            _db.Set<Core.Entities.User>().Add(currentUser);

            await _db.SaveChangesAsync();
        }

        return Ok(ToDto(currentUser));
    }

    // =========================================
    // PUT /Profile
    // =========================================

    [HttpPut]
    public async Task<ActionResult<ProfileDto>> UpdateProfile(
        [FromBody] UpdateProfileDto input)
    {
        var currentUser = await FindCurrentUserAsync();

        if (currentUser is null)
        {
            return NotFound("User profile not found.");
        }

        // ================================
        // VALIDATION
        // ================================

        if (string.IsNullOrWhiteSpace(input.FirstName))
        {
            return BadRequest("First name is required.");
        }

        if (string.IsNullOrWhiteSpace(input.LastName))
        {
            return BadRequest("Last name is required.");
        }

        if (input.FirstName.Trim().Length > 256)
        {
            return BadRequest("First name is too long.");
        }

        if (input.LastName.Trim().Length > 256)
        {
            return BadRequest("Last name is too long.");
        }

        if (input.Phone?.Length > 40)
        {
            return BadRequest("Phone number is too long.");
        }

        if (input.ProfileImage?.Length > 1500000)
        {
            return BadRequest("Profile image is too large.");
        }

        // ================================
        // UPDATE PROFILE
        // ================================

        currentUser.FirstName = input.FirstName.Trim();

        currentUser.LastName = input.LastName.Trim();

        currentUser.Phone = input.Phone?.Trim();

        currentUser.ProfileImage =
            string.IsNullOrWhiteSpace(input.ProfileImage)
                ? null
                : input.ProfileImage;

        await _db.SaveChangesAsync();

        return Ok(ToDto(currentUser));
    }
}